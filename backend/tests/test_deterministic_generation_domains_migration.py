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
        db.executescript(migration.read_text(encoding='utf-8'))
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
