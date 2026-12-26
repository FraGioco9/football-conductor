import type {DatabaseSync} from 'node:sqlite';

export interface IntegrityCheckItem {
 name:string;
 ok:boolean;
 count?:number;
 total?:number;
}

export interface IntegrityViolation {
 code:string;
 count?:number;
 total?:number;
 detail?:unknown;
 sample?:unknown[];
 tables?:string[];
 rows?:unknown[];
}

export interface DatabaseIntegrityAudit {
 ok:boolean;
 kind:'game'|'support'|'support-recovery';
 runtimeLayer:'local-sqlite-node';
 replacesMiniflareD1:false;
 tableCount:number;
 checks:IntegrityCheckItem[];
 violations:IntegrityViolation[];
}

export interface MigrationApplyResult {
 newlyApplied:string[];
 skipped:string[];
 totalApplied:number;
}

export interface MigrationSafetyScenario {
 name:string;
 ok:boolean;
 migrationsApplied?:number;
 resumedSkipped?:number;
 phase1Migrations?:number;
 phase2Migrations?:number;
 preservedOk?:boolean;
 tableCount?:number;
 violations:IntegrityViolation[];
}

export interface MigrationSafetyReport {
 status:'PASS'|'FAIL';
 ok:boolean;
 runtimeLayer:'local-sqlite-node';
 replacesMiniflareD1:false;
 isolatedTempDir:string;
 cleanedUp:boolean;
 durationMs:number;
 scenarios:MigrationSafetyScenario[];
}

export function assertSafeTestDbPath(dbPath:string):string;
export function listSqlMigrations(dirPath:string):string[];
export function ensureMigrationsTable(db:DatabaseSync):void;
export function applyMigrationFiles(
 db:DatabaseSync,
 files:Array<{name:string;path?:string;sql?:string}>,
 options?:{skipApplied?:boolean}
):MigrationApplyResult;
export function applyMigrationDirectory(
 db:DatabaseSync,
 dirPath:string,
 options?:{limit?:number|null;skipApplied?:boolean}
):MigrationApplyResult;
export function auditDatabaseIntegrity(
 db:DatabaseSync,
 options?:{kind?:'game'|'support'|'support-recovery'}
):DatabaseIntegrityAudit;
export function verifyMigrationSafety(options?:{root?:string}):MigrationSafetyReport;
