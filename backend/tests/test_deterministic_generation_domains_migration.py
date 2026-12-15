"""LEG-02: actual migration chain in disposable in-memory SQLite only."""
import sqlite3
import unittest
from pathlib import Path

MIGRATIONS = Path(__file__).resolve().parents[1] / 'migrations'

class DeterministicGenerationDomainsMigrationTest(unittest.TestCase):
    def test_additive_pin_upgrade_and_rollback(self):
        db = sqlite3.connect(':memory:')
        self.addCleanup(db.close)
        db.execute('PRAGMA foreign_keys=ON')
        paths = sorted(MIGRATIONS.glob('*.sql'))
        migration = next(p for p in paths if p.name.startswith('0072_'))
        for p in paths:
            if p == migration:
                break
            db.executescript(p.read_text(encoding='utf-8'))
        world = db.execute('SELECT * FROM world_state').fetchall()
        generation = db.execute('SELECT generation FROM world_state WHERE id=1').fetchone()[0]
        # Exercise 0072 under a stricter compound SELECT limit than D1.
        previous_limit = db.setlimit(sqlite3.SQLITE_LIMIT_COMPOUND_SELECT, 1)
        try:
            db.executescript(migration.read_text(encoding='utf-8'))
        finally:
            db.setlimit(sqlite3.SQLITE_LIMIT_COMPOUND_SELECT, previous_limit)
        pins = lambda: db.execute('SELECT * FROM deterministic_generation_domains ORDER BY generation').fetchall()
        self.assertEqual(db.execute('SELECT * FROM world_state').fetchall(), world)
        self.assertEqual(pins(), [(generation,1,1)])
        for sql in [
            'UPDATE deterministic_generation_domains SET progression_version=2 WHERE generation=?',
            'DELETE FROM deterministic_generation_domains WHERE generation=?',
            'INSERT OR REPLACE INTO deterministic_generation_domains VALUES(?,2,2)',
            'INSERT OR IGNORE INTO deterministic_generation_domains VALUES(?,2,2)',
        ]:
            with self.assertRaises(sqlite3.IntegrityError):
                db.execute(sql,(generation,))
        db.rollback()
        self.assertEqual(pins(), [(generation,1,1)])
        target = '11111111-1111-4111-8111-111111111111'
        db.execute('BEGIN')
        db.execute('INSERT INTO deterministic_generation_domains VALUES(?,2,2)',(target,))
        db.execute('UPDATE world_state SET generation=? WHERE id=1',(target,))
        self.assertEqual(db.execute('SELECT match_slot_version,progression_version FROM deterministic_generation_domains WHERE generation=?',(target,)).fetchone(),(2,2))
        db.rollback()
        self.assertEqual(db.execute('SELECT * FROM world_state').fetchall(), world)
        self.assertEqual(pins(),[(generation,1,1)])
        with db:
            db.execute('INSERT INTO deterministic_generation_domains VALUES(?,2,2)',(target,))
            db.execute('UPDATE world_state SET generation=? WHERE id=1',(target,))
        self.assertCountEqual(pins(),[(generation,1,1),(target,2,2)])
        fallback = '22222222-2222-4222-8222-222222222222'
        with db:
            db.execute('UPDATE world_state SET generation=? WHERE id=1',(fallback,))
        self.assertCountEqual(pins(),[(generation,1,1),(target,2,2),(fallback,1,1)])
        self.assertEqual(db.execute('PRAGMA foreign_key_check').fetchall(),[])

    def test_all_eight_sources_under_compound_limit(self):
        # Minimal schema reproduces every source column without unrelated world
        # constraints. This independently checks the exact backfill set.
        sources = [["world_state","generation"],["season_match_slots","generation"],["season_knockout_match_slots","generation"],["player_progression_state","baseline_world_generation"],["progression_generation_pins","generation"],["club_training_revisions","generation"],["club_training_frozen_sessions","generation"],["player_progression_event_receipts","world_generation"]]
        for invalid in (False, True):
            with self.subTest(invalid=invalid):
                db = sqlite3.connect(':memory:')
                try:
                    db.execute('CREATE TABLE world_state(id INTEGER, generation TEXT)')
                    common = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
                    expected = {common}
                    for i,(table,column) in enumerate(sources):
                        unique = f'{i:08d}-0000-4000-8000-000000000001'
                        expected.add(unique)
                        if table == 'world_state':
                            db.execute('INSERT INTO world_state VALUES(1,?)',(unique,))
                            db.execute('INSERT INTO world_state VALUES(2,?)',('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',))
                        else:
                            db.execute(f'CREATE TABLE {table}({column} TEXT)')
                            db.executemany(f'INSERT INTO {table} VALUES(?)',[(unique,),(common,),(unique,)])
                    if invalid:
                        db.execute('INSERT INTO player_progression_event_receipts VALUES(?)',('invalid',))
                    db.commit()
                    db.setlimit(sqlite3.SQLITE_LIMIT_COMPOUND_SELECT, 1)
                    sql = (MIGRATIONS/'0072_deterministic_generation_domains.sql').read_text(encoding='utf-8')
                    if invalid:
                        with self.assertRaises(sqlite3.IntegrityError):
                            db.executescript('BEGIN;\n'+sql+'\nCOMMIT;')
                        db.rollback()
                        self.assertIsNone(db.execute("SELECT name FROM sqlite_schema WHERE name='deterministic_generation_domains'").fetchone())
                    else:
                        db.executescript('BEGIN;\n'+sql+'\nCOMMIT;')
                        self.assertCountEqual(db.execute('SELECT generation,match_slot_version,progression_version FROM deterministic_generation_domains').fetchall(),[(g,1,1) for g in expected])
                finally:
                    db.close()
