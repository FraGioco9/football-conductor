import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {resolve,dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {
 ADMIN_ROUTE_METHODS,
 ACCOUNT_ROUTE_METHODS,
 API_ROUTE_INVENTORY,
 DEV_ROUTE_EXCEPTIONS
} from '../src/api-route-inventory.mjs';
import {
 projectPublicFootballerCard,
 projectPublicFootballerProfile,
 projectPublicFootballerDirectoryRecord,
 PUBLIC_FOOTBALLER_ATTRIBUTE_KEYS
} from '../src/footballer-public-projection.ts';

const SRC_DIR=resolve(dirname(fileURLToPath(import.meta.url)),'..','src');
const BACKEND_DIR=resolve(dirname(fileURLToPath(import.meta.url)),'..');

// Exact router-delegation prefixes (not standalone endpoints)
const ROUTER_PREFIX_GUARDS=new Set(['/api/account','/api/admin']);

export function extractStaticHandlerRoutes(source:string):string[]{
 const found=new Set<string>();
 const exactRe=/(?:url\.pathname|path)\s*===\s*['"](\/api\/[^'"]+)['"]/g;
 for(const match of source.matchAll(exactRe)){
  const route=match[1];
  if(!ROUTER_PREFIX_GUARDS.has(route))found.add(route);
 }
 return [...found].sort();
}

export function auditRouteInventoryAlignment(sources:Readonly<Record<string,string>>){
 const registeredStatic=new Set<string>([
  ...API_ROUTE_INVENTORY.map(r=>r.path),
  ...Object.keys(ADMIN_ROUTE_METHODS),
  ...Object.keys(ACCOUNT_ROUTE_METHODS),
  ...DEV_ROUTE_EXCEPTIONS.map(r=>r.path)
 ]);
 const unregistered:Array<{file:string;route:string}>=[];
 for(const [file,source] of Object.entries(sources)){
  for(const route of extractStaticHandlerRoutes(source)){
   if(!registeredStatic.has(route)){
    unregistered.push({file,route});
   }
  }
 }
 return {ok:unregistered.length===0,unregistered};
}

test('all static API routes dispatched in index.ts, http-player.ts, and http-admin.ts are registered in api-route-inventory.mjs',()=>{
 const sources={
  'backend/src/index.ts':readFileSync(resolve(SRC_DIR,'index.ts'),'utf8'),
  'backend/src/http-player.ts':readFileSync(resolve(SRC_DIR,'http-player.ts'),'utf8'),
  'backend/src/http-admin.ts':readFileSync(resolve(SRC_DIR,'http-admin.ts'),'utf8')
 };
 const audit=auditRouteInventoryAlignment(sources);
 assert.deepEqual(audit.unregistered,[],'Unregistered static handler routes detected: '+JSON.stringify(audit.unregistered));
 assert.equal(audit.ok,true);
});

test('ADMIN_ROUTE_METHODS and ACCOUNT_ROUTE_METHODS are 100% synchronized with API_ROUTE_INVENTORY',()=>{
 const byPath=new Map(API_ROUTE_INVENTORY.map(r=>[r.path,r]));
 assert.equal(byPath.size,API_ROUTE_INVENTORY.length,'Duplicate path in API_ROUTE_INVENTORY');
 for(const [path,method] of Object.entries(ADMIN_ROUTE_METHODS)){
  const entry=byPath.get(path);
  assert.ok(entry,`Missing admin route in API_ROUTE_INVENTORY: ${path}`);
  assert.equal(entry.access,'admin',path);
  assert.equal(entry.method,method,path);
 }
 for(const [path,method] of Object.entries(ACCOUNT_ROUTE_METHODS)){
  const entry=byPath.get(path);
  assert.ok(entry,`Missing account route in API_ROUTE_INVENTORY: ${path}`);
  assert.equal(entry.access,'account',path);
  assert.equal(entry.method,method,path);
 }
});

test('negative fixture (Scenario 3): detects an unregistered route added to a Worker handler',()=>{
 const fakeHandler=`
  if (url.pathname === '/api/world') return ok();
  if (url.pathname === '/api/unregistered-secret-endpoint') return ok();
 `;
 const audit=auditRouteInventoryAlignment({'backend/src/index.ts':fakeHandler});
 assert.equal(audit.ok,false);
 assert.deepEqual(audit.unregistered,[{file:'backend/src/index.ts',route:'/api/unregistered-secret-endpoint'}]);
});

test('negative fixture (Scenario 2): real backend TypeScript compiler rejects type mismatch with TS2322',()=>{
 const dir=mkdtempSync(join(tmpdir(),'fc-backend-tsc-'));
 try{
  writeFileSync(join(dir,'tsconfig.json'),JSON.stringify({compilerOptions:{strict:true,noEmit:true,target:'ES2022',module:'NodeNext',moduleResolution:'NodeNext'}},null,2));
  writeFileSync(join(dir,'broken.ts'),'export const bad: number = "not-a-number";\n');
  const tscBin=join(BACKEND_DIR,'node_modules','typescript','bin','tsc');
  const res=spawnSync(process.execPath,[tscBin,'--noEmit','-p',join(dir,'tsconfig.json')],{cwd:dir,encoding:'utf8'});
  assert.notEqual(res.status,0);
  assert.match((res.stdout||'')+(res.stderr||''),/TS2322/);
 }finally{
  rmSync(dir,{recursive:true,force:true});
 }
});

test('public footballer projection strictly excludes private internal fields',()=>{
 const attrs=Object.fromEntries(PUBLIC_FOOTBALLER_ATTRIBUTE_KEYS.map(k=>[k,65]));
 const internalWithSecrets={
  first_name:'Marco',
  last_name:'Verdi',
  nationality:'IT',
  primary_position:'CM',
  secondary_positions:['DM'],
  height_cm:180,
  preferred_foot:'right' as const,
  career_status:'active',
  attributes:attrs,
  birthplace:null,
  // Private internal fields that must never leak into public projections:
  development_aptitude:92,
  generation_seed:'secret-seed-123',
  retirement_age:37,
  initial_age:18,
  retirement_seed:'secret-ret-seed'
 };
 const card=projectPublicFootballerCard(internalWithSecrets,{publicId:42,currentAge:22});
 const profile=projectPublicFootballerProfile(internalWithSecrets,{publicId:42,currentAge:22});
 const dir=projectPublicFootballerDirectoryRecord(internalWithSecrets,{publicId:42,currentAge:22});
 for(const projected of [card,profile,dir]){
  const serialized=JSON.stringify(projected);
  for(const forbidden of ['development_aptitude','generation_seed','retirement_age','initial_age','retirement_seed']){
   assert.equal(serialized.includes(forbidden),false,`Private field leaked: ${forbidden}`);
  }
 }
});
