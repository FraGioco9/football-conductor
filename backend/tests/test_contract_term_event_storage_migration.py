"""R2 inert storage and structural constraints, disposable SQLite only."""
import hashlib
import sqlite3
import unittest
from pathlib import Path

M = Path(__file__).resolve().parents[1] / 'migrations'
DDL = M / '0067_contract_term_event_storage.sql'
GEN = '00000000-0000-4000-8000-000000000001'
OTHER = '00000000-0000-4000-8000-000000000002'
TABLE = 'pc_contract_term_events'


class ContractTermEventStorageTest(unittest.TestCase):
    def test_exact_storage_on_full_migration_chain(self):
        """Use actual project migrations, including the unchanged 0059 enum."""
        self.assertEqual(hashlib.sha256(DDL.read_bytes()).hexdigest(),
                         '2b97c9777e5a3cfdc0478885b5441158a5ed0365a95c057412f1b1e8efd7a848')
        for mode in (0, 1):
            with self.subTest(recursive_triggers=mode), sqlite3.connect(':memory:') as db:
                db.execute('PRAGMA foreign_keys=ON')
                # Existing migrations have their own rehearsal assumptions.
                self.assertTrue((M / '0059_player_contract_clock_storage.sql').is_file())
                self.assertTrue((M / '0062_player_contract_integration_storage.sql').is_file())
                for migration in sorted(M.glob('*.sql')):
                    if int(migration.name[:4]) < 67:
                        db.executescript(migration.read_text(encoding='utf-8'))
                db.commit()
                db.execute(f'PRAGMA recursive_triggers={mode}')
                before = set(db.execute("SELECT type,name,sql FROM sqlite_schema WHERE sql IS NOT NULL"))
                from collections import Counter
                rows = {name: Counter(db.execute('SELECT * FROM "' + name + '"'))
                        for kind, name, _ in before if kind == 'table' and not name.startswith('sqlite_')}
                db.executescript('BEGIN;\n' + DDL.read_text(encoding='utf-8'))
                self.assertTrue(db.in_transaction)
                db.rollback()
                self.assertEqual(set(db.execute("SELECT type,name,sql FROM sqlite_schema WHERE sql IS NOT NULL")), before)
                db.executescript(DDL.read_text(encoding='utf-8'))
                after = set(db.execute("SELECT type,name,sql FROM sqlite_schema WHERE sql IS NOT NULL"))
                self.assertTrue(before <= after)
                self.assertEqual({(kind,name) for kind,name,_ in after-before},
                                 {('table',TABLE)} | {('index',TABLE+s) for s in ('_history','_renewal_successor','_retraction')}
                                 | {('trigger',TABLE+s) for s in ('_identity_guard','_no_update','_no_delete','_hold_insert')})
                for name, old in rows.items():
                    self.assertEqual(Counter(db.execute('SELECT * FROM "' + name + '"')), old, name)
                for modifier in ('', ' OR IGNORE', ' OR REPLACE', ' OR FAIL', ' OR ROLLBACK', ' OR ABORT'):
                    with self.assertRaises(sqlite3.IntegrityError):
                        db.execute('INSERT' + modifier + ' INTO ' + TABLE + ' VALUES(?,?,?,?,?,?,?,?)',
                                   (GEN, 1, 1, 'renewal', 2, 0, 2, None))
                self.assertEqual(db.execute('SELECT COUNT(*) FROM ' + TABLE).fetchone(), (0,))
                self.assertEqual(db.execute('PRAGMA foreign_key_check').fetchall(), [])
                self.assertEqual(db.execute('PRAGMA integrity_check').fetchall(), [('ok',)])

    def fixture(self, mode):
        # Reduced disposable parents model the FUTURE dedicated cancellation
        # operation kind. They do not prove actual 0059/0062 writer integration.
        db = sqlite3.connect(':memory:')
        db.execute('PRAGMA foreign_keys=ON')
        db.execute(f'PRAGMA recursive_triggers={mode}')
        db.executescript('''
        CREATE TABLE player_signed_contracts(id INTEGER PRIMARY KEY,world_generation TEXT,player_id INTEGER,club_key TEXT,start_tick INTEGER,clock_start_order INTEGER,clock_signed_order INTEGER,scheduled_end_tick INTEGER,closed_tick INTEGER,close_reason TEXT);
        CREATE TABLE player_contract_clock_operations(generation TEXT,operation_order INTEGER,kind TEXT,observed_tick INTEGER,PRIMARY KEY(generation,operation_order));
        CREATE TABLE pc_clock_fact_completions(generation TEXT,operation_order INTEGER,PRIMARY KEY(generation,operation_order),FOREIGN KEY(generation,operation_order) REFERENCES player_contract_clock_operations(generation,operation_order));
        CREATE TABLE pc_clock_fact_obligations(generation TEXT,operation_order INTEGER,PRIMARY KEY(generation,operation_order),FOREIGN KEY(generation,operation_order) REFERENCES pc_clock_fact_completions(generation,operation_order) DEFERRABLE INITIALLY DEFERRED);
        ''')
        db.executescript(DDL.read_text(encoding='utf-8'))
        db.execute('INSERT INTO player_signed_contracts VALUES(1,?,1,\'IT-1\',0,0,0,56,NULL,NULL)', (GEN,))
        for identifier, order, start in ((2, 1, 8), (3, 3, 8), (4, 5, 9)):
            db.execute('INSERT INTO player_signed_contracts VALUES(?,?,1,\'IT-1\',?,0,?,112,NULL,NULL)', (identifier, GEN, start, order))
        db.execute('INSERT INTO player_signed_contracts VALUES(5,?,2,\'IT-1\',0,0,0,56,NULL,NULL)', (GEN,))
        db.execute('INSERT INTO player_signed_contracts VALUES(6,?,1,\'IT-1\',8,0,1,112,NULL,NULL)', (OTHER,))
        db.execute('INSERT INTO player_signed_contracts VALUES(7,?,3,\'IT-2\',0,0,0,112,NULL,NULL)', (GEN,))
        for order, kind, tick in ((1,'renewal',7),(2,'renewal_cancel',7),(3,'renewal',7),(4,'renewal_cancel',7),(5,'renewal',8),(6,'renewal_cancel',9),(7,'mutual_release',10),(8,'season_boundary',56),(9,'renewal_cancel',7),(10,'renewal_cancel',7)):
            db.execute('INSERT INTO player_contract_clock_operations VALUES(?,?,?,?)',(GEN,order,kind,tick))
        db.commit()
        return db

    def event(self, db, order, contract, kind, tick, coord, successor=None, retract=None, modifier=''):
        db.execute('INSERT'+modifier+' INTO '+TABLE+' VALUES(?,?,?,?,?,?,?,?)',
                   (GEN,order,contract,kind,tick,coord,successor,retract))

    def bind(self, db, order):
        db.execute('INSERT INTO pc_clock_fact_obligations VALUES(?,?)',(GEN,order))
        db.execute('INSERT INTO pc_clock_fact_completions VALUES(?,?)',(GEN,order))

    def test_review_only_repeated_retraction_and_atomic_obligation(self):
        for mode in (0, 1):
            with self.subTest(recursive_triggers=mode), self.fixture(mode) as db:
                with self.assertRaisesRegex(sqlite3.IntegrityError, 'storage HOLD'):
                    self.event(db,1,1,'renewal',8,0,2)
                db.execute('DROP TRIGGER pc_contract_term_events_hold_insert')
                db.commit()
                before = list(db.execute('SELECT * FROM player_signed_contracts ORDER BY id'))
                self.event(db,1,1,'renewal',8,0,2)
                with self.assertRaises(sqlite3.IntegrityError):
                    db.commit()
                db.rollback()
                self.assertEqual(db.execute('SELECT COUNT(*) FROM '+TABLE).fetchone(), (0,))
                self.event(db,1,1,'renewal',8,0,2)
                db.execute('INSERT INTO pc_clock_fact_obligations VALUES(?,?)',(GEN,1))
                with self.assertRaises(sqlite3.IntegrityError):
                    db.commit()
                db.rollback()
                self.assertEqual(db.execute('SELECT COUNT(*) FROM '+TABLE).fetchone(), (0,))
                self.assertEqual(db.execute('SELECT COUNT(*) FROM pc_clock_fact_obligations').fetchone(), (0,))
                for order, kind, successor, retract in ((1,'renewal',2,None),(2,'renewal_cancel',2,1),(3,'renewal',3,None),(4,'renewal_cancel',3,3)):
                    self.event(db,order,1,kind,8 if kind=='renewal' else 7,0 if kind=='renewal' else order,successor,retract)
                    self.bind(db,order)
                    db.commit()
                self.event(db,7,1,'release',10,7)
                self.bind(db,7)
                db.commit()
                self.event(db,8,7,'retirement',56,0)
                self.event(db,8,5,'expiry',56,0)
                self.bind(db,8)
                db.commit()
                self.assertEqual(db.execute('SELECT operation_order,contract_id,kind,retracts_renewal_order FROM '+TABLE+' ORDER BY 1,2').fetchall(),
                                 [(1,1,'renewal',None),(2,1,'renewal_cancel',1),(3,1,'renewal',None),(4,1,'renewal_cancel',3),(7,1,'release',None),(8,5,'expiry',None),(8,7,'retirement',None)])
                self.assertEqual(list(db.execute('SELECT * FROM player_signed_contracts ORDER BY id')),before)
                for sql in ('UPDATE '+TABLE+' SET effective_tick=9 WHERE operation_order=1','DELETE FROM '+TABLE+' WHERE operation_order=1'):
                    with self.assertRaisesRegex(sqlite3.IntegrityError, 'immutable contract term event'):
                        db.execute(sql)
                for mod in (' OR IGNORE',' OR REPLACE',''):
                    with self.assertRaisesRegex(sqlite3.IntegrityError, 'duplicate contract term event'):
                        self.event(db,1,1,'renewal',8,0,2,modifier=mod)
                    with self.assertRaisesRegex(sqlite3.IntegrityError, 'duplicate contract term event'):
                        self.event(db,9,1,'renewal_cancel',7,9,2,1,modifier=mod)
                self.assertEqual(db.execute('SELECT COUNT(*) FROM '+TABLE).fetchone(),(7,))
                self.assertEqual(db.execute('PRAGMA foreign_key_check').fetchall(),[])

    def test_review_only_wrong_identity_and_late_retraction(self):
        for mode in (0,1):
            with self.subTest(recursive_triggers=mode), self.fixture(mode) as db:
                db.execute('DROP TRIGGER pc_contract_term_events_hold_insert')
                for bad in ((1,1,'renewal',8,0,6,None),(1,5,'renewal',8,0,2,None),(1,1,'renewal',7,0,2,None),(1,1,'renewal',8,0,None,None),(2,1,'renewal_cancel',7,2,2,None),(2,1,'renewal_cancel',7,2,2,1),(2,1,'release',7,2,None,None)):
                    with self.assertRaises(sqlite3.IntegrityError):
                        self.event(db,*bad)
                self.event(db,1,1,'renewal',8,0,2)
                self.bind(db,1)
                db.commit()
                with self.assertRaisesRegex(sqlite3.IntegrityError,'invalid renewal successor'):
                    self.event(db,3,1,'renewal',8,0,3)
                with self.assertRaises(sqlite3.IntegrityError):
                    self.event(db,2,1,'renewal_cancel',7,2,3,1)
                self.event(db,2,1,'renewal_cancel',7,2,2,1)
                self.bind(db,2)
                db.commit()
                self.event(db,5,1,'renewal',9,0,4)
                self.bind(db,5)
                db.commit()
                with self.assertRaisesRegex(sqlite3.IntegrityError,'invalid renewal retraction'):
                    self.event(db,6,1,'renewal_cancel',9,6,4,5)
                self.assertEqual(db.execute('SELECT COUNT(*) FROM '+TABLE).fetchone(),(3,))
