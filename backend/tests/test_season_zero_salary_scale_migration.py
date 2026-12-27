"""Season 0 provisional salaries move to the approved CC scale (#1231): isolated SQLite checks."""
import json
import sqlite3
import unittest
from pathlib import Path

MIGRATIONS=Path(__file__).resolve().parents[1]/'migrations'
NAME='0079_season0_salary_scale.sql'
PROVISIONAL='C1-genesis-provisional'
AMOUNTS='annual_salary_cc,minimum_cc,reference_cc,maximum_cc,ai_demand_cc'
# Independent expectations: literal amounts at and around every band limit.
SCALE=((20_750,20_750),(20_874,20_750),(20_875,21_000),(24_999,25_000),(25_249,25_000),(25_250,25_500),
       (49_999,50_000),(50_499,50_000),(50_500,51_000),(99_999,100_000),(101_249,100_000),(101_250,102_500),
       (249_999,250_000),(252_499,250_000),(252_500,255_000),(499_999,500_000),(504_999,500_000),(505_000,510_000),
       (999_999,1_000_000),(1_024_999,1_000_000),(1_025_000,1_050_000),(4_999_999,5_000_000),
       (5_049_999,5_000_000),(5_050_000,5_100_000),(9_999_999,10_000_000),(10_124_999,10_000_000),
       (10_125_000,10_250_000),(16_460_000,16_500_000),(24_999_999,25_000_000),(25_249_999,25_000_000),
       (25_250_000,25_500_000),(49_999_999,50_000_000),(50_499_999,50_000_000),(50_500_000,51_000_000),
       (999_999_999,1_000_000_000),(1_004_999_999,1_000_000_000),(1_005_000_000,1_010_000_000))


class SeasonZeroSalaryScaleMigrationTest(unittest.TestCase):
    def setUp(self):
        self.db=sqlite3.connect(':memory:')
        self.addCleanup(self.db.close)
        self.db.execute('PRAGMA foreign_keys=ON')
        for path in sorted(MIGRATIONS.glob('*.sql')):
            if path.name<NAME:
                self.db.executescript(path.read_text(encoding='utf-8'))
        self.generation=self.db.execute('SELECT generation FROM world_state').fetchone()[0]
        self.db.execute("INSERT INTO player_accounts(id,email_normalized,password_verifier,credential_version,email_verified_at,status,created_at,updated_at) VALUES('fixture','fixture@example.invalid','synthetic',1,1,'active',1,1)")
        self.draft='00000000-0000-4000-8000-000000000079'
        self.db.execute("INSERT INTO player_generation_drafts(id,world_generation,season_number,account_id,options_json,candidates_json,count,seed,status,created_at,expires_at,committed_at) VALUES(?,?,0,'fixture','{}','[{}]',1,'fixture','committed',1,2,1)",(self.draft,self.generation))
        self.db.commit()

    def contract(self,player,salary,policy=PROVISIONAL,bounds=None):
        low,reference,high=bounds or (salary,salary,salary)
        payload=json.dumps({'id':player,'age':18,'initial_age':18,'retirement_age':39,'first_name':'Synthetic','last_name':'Player','career_status':'active','nationality':'ITA','attributes':{'speed':50}})
        self.db.execute('INSERT INTO generated_players(id,batch_id,world_generation,entry_season,payload_json,created_at) VALUES(?,?,?,0,?,1)',(player,self.draft,self.generation,payload))
        self.db.execute('INSERT INTO player_signed_contracts(player_id,world_generation,club_key,signed_at_ms,start_tick,duration_seasons,scheduled_end_tick,'
                        +AMOUNTS+",policy_version,signing_key) VALUES(?,?,'IT-1',1,0,1,56,?,?,?,?,?,?,?)",
                        (player,self.generation,salary,low,reference,high,salary,policy,f'fixture-{player}'))
        self.db.commit()

    def migrate(self):
        # D1 applies one migration file atomically.
        try:
            self.db.executescript('BEGIN;'+(MIGRATIONS/NAME).read_text(encoding='utf-8')+'COMMIT;')
        except sqlite3.Error:
            self.db.rollback()
            raise

    def amounts(self,player):
        return self.db.execute('SELECT '+AMOUNTS+' FROM player_signed_contracts WHERE player_id=?',(player,)).fetchone()

    def schema(self):
        return sorted(self.db.execute('SELECT type,name,tbl_name,sql FROM sqlite_schema').fetchall(),key=repr)

    def rows(self):
        return self.db.execute('SELECT * FROM player_signed_contracts ORDER BY id').fetchall()

    def revision(self):
        return self.db.execute('SELECT revision FROM world_state').fetchone()[0]

    def test_every_band_and_only_the_amounts(self):
        for player,(before,_) in enumerate(SCALE,1):
            self.contract(player,before)
        columns=[r[1] for r in self.db.execute('PRAGMA table_info(player_signed_contracts)') if r[1] not in AMOUNTS.split(',')]
        other=lambda:self.db.execute('SELECT '+','.join(columns)+' FROM player_signed_contracts ORDER BY id').fetchall()
        untouched,schema,revision=other(),self.schema(),self.revision()
        self.migrate()
        for player,(before,after) in enumerate(SCALE,1):
            with self.subTest(before=before):
                self.assertEqual(self.amounts(player),(after,)*5)
        self.assertEqual(other(),untouched)
        # Scratch tables gone, immutability trigger restored with the same text.
        self.assertEqual(self.schema(),schema)
        self.assertEqual(self.revision(),revision+1)
        self.assertEqual(self.db.execute('PRAGMA foreign_key_check').fetchall(),[])
        with self.assertRaisesRegex(sqlite3.IntegrityError,'immutable contract history'):
            self.db.execute('UPDATE player_signed_contracts SET annual_salary_cc=annual_salary_cc+1,ai_demand_cc=ai_demand_cc+1,maximum_cc=maximum_cc+1')
        self.db.rollback()
        # A second run finds nothing to change.
        rows=self.rows()
        self.migrate()
        self.assertEqual(self.rows(),rows)
        self.assertEqual(self.revision(),revision+1)

    def test_distinct_bounds_keep_their_order(self):
        self.contract(1,101_300,bounds=(20_801,99_999,252_501))
        self.migrate()
        self.assertEqual(self.amounts(1),(102_500,20_750,100_000,255_000,102_500))

    def test_other_policies_and_closed_contracts_are_untouched(self):
        self.contract(1,50,'contract-draft-v1',(40,40,80))
        self.contract(2,101_301,'another-policy')
        self.contract(3,101_301)
        self.db.execute("UPDATE player_signed_contracts SET closed_tick=0,close_reason='release' WHERE player_id=3")
        self.db.commit()
        rows,revision=self.rows(),self.revision()
        self.migrate()
        self.assertEqual(self.rows(),rows)
        self.assertEqual(self.revision(),revision)

    def test_empty_database_is_a_no_op(self):
        schema,revision=self.schema(),self.revision()
        self.migrate()
        self.assertEqual(self.schema(),schema)
        self.assertEqual(self.revision(),revision)

    def assert_refused(self):
        rows,schema,revision=self.rows(),self.schema(),self.revision()
        with self.assertRaisesRegex(sqlite3.IntegrityError,'must_be_true'):
            self.migrate()
        self.assertEqual(self.rows(),rows)
        self.assertEqual(self.schema(),schema)
        self.assertEqual(self.revision(),revision)

    def without_triggers(self,table,statement,values=()):
        """Build a state the guards normally prevent, then put the guards back."""
        triggers=self.db.execute("SELECT name,sql FROM sqlite_schema WHERE type='trigger' AND tbl_name=?",(table,)).fetchall()
        for name,_ in triggers:
            self.db.execute(f'DROP TRIGGER "{name}"')
        self.db.execute(statement,values)
        for _,sql in triggers:
            self.db.execute(sql)
        self.db.commit()

    def test_refused_once_the_season_has_started(self):
        self.contract(1,101_301)
        self.without_triggers('world_state',"UPDATE world_state SET season_number=1,phase='preparing'")
        self.assert_refused()

    def test_refused_when_a_salary_was_claimed(self):
        self.contract(1,101_301)
        contract=self.db.execute('SELECT id FROM player_signed_contracts').fetchone()[0]
        columns=[r[1] for r in self.db.execute('PRAGMA table_info(payroll_claims)')]
        value={'id':'claim','run_id':'run','contract_id':contract,'recipient_id':'reserve','from_tick':0,'to_tick':1}
        self.db.execute('PRAGMA foreign_keys=OFF')
        self.without_triggers('payroll_claims','INSERT INTO payroll_claims('+','.join(columns)+') VALUES('+','.join('?'*len(columns))+')',
                              [value.get(c,1) for c in columns])
        self.db.execute('PRAGMA foreign_keys=ON')
        self.assert_refused()


if __name__=='__main__':
    unittest.main()
