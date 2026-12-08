import {beforeAll,it,expect} from 'vitest';
import {env} from 'cloudflare:workers';
import {applyD1Migrations} from 'cloudflare:test';
import worker from '../src/index.ts';
import {hashPassword} from '../src/passwords.ts';
import type {Database} from '../src/database.ts';
const binding=env as any,db=binding.DB as Database,origin='https://preview.example.invalid';
const config={...binding,PLAYER_MODE:'preview',PLAYER_ORIGIN:origin,PLAYER_TRUSTED_SOURCE:'cloudflare'};
const password='synthetic-shared-player-password-2026';
const call=(path:string,body?:unknown,headers:Record<string,string>={},configuration:any=config)=>worker.fetch(new Request(origin+path,{method:body===undefined?'GET':'POST',headers:{'CF-Connecting-IP':'192.0.2.10',Origin:origin,...(body===undefined?{}:{'Content-Type':'application/json'}),...headers},...(body===undefined?{}:{body:JSON.stringify(body)})}),configuration);
const cookie=(r:Response)=>r.headers.get('set-cookie')!.split(';')[0];
beforeAll(async()=>{
 await applyD1Migrations(db,binding.TEST_MIGRATIONS);
 await db.prepare("INSERT INTO account_environment_pool VALUES(1,'dev-preview',1)").run();
 const now=Math.floor(Date.now()/1000),verifier=await hashPassword(password);
 await db.prepare('INSERT INTO player_accounts(id,email_normalized,password_verifier,email_verified_at,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?)').bind('shared-player','shared@example.invalid',verifier,now,'active',now,now).run();
});
it('advertises only the correctly stamped Preview backend without secrets or world payloads',async()=>{
 expect((await call('/api/environment')).status).toBe(404);
 const r=await call('/api/dev/environment');expect(r.status).toBe(200);
 expect(await r.json()).toEqual({schemaVersion:1,pool:'dev-preview',origin,sharedWorld:true,separateSignIn:true});
 expect(r.headers.get('cache-control')).toContain('no-store');
 expect((await call('/api/dev/environment',undefined,{}, {...config,PLAYER_MODE:'production'})).status).toBe(503);
});
it('two frontend sign-ins share identity and world while logout affects only one session',async()=>{
 const payload={email:'shared@example.invalid',password};
 const dev=await call('/api/account/login',payload,{'X-FA-Expected-Pool':'dev-preview'});
 const preview=await call('/api/account/login',payload);
 expect(dev.status).toBe(200);expect(preview.status).toBe(200);
 expect(dev.headers.get('set-cookie')).toContain('__Host-fc_player=');expect(dev.headers.get('set-cookie')).toContain('Secure; HttpOnly; SameSite=Strict; Path=/');
 const devCookie=cookie(dev),previewCookie=cookie(preview);expect(devCookie).not.toBe(previewCookie);
 const devData=await dev.json() as any,previewData=await preview.json() as any;
 expect(devData.actor).toEqual(previewData.actor);
 expect(await (await call('/api/world',undefined,{Cookie:devCookie})).json()).toEqual(await (await call('/api/world',undefined,{Cookie:previewCookie})).json());
 const signedOut=await call('/api/account/logout',{}, {Cookie:devCookie,'X-CSRF-Token':devData.csrfToken});expect(signedOut.status).toBe(200);
 expect((await call('/api/account/session',undefined,{Cookie:devCookie})).status).toBe(401);
 expect((await call('/api/account/session',undefined,{Cookie:previewCookie})).status).toBe(200);
 expect((await call('/api/admin/world',undefined,{Cookie:previewCookie})).status).toBe(403);
});
it('local Worker with shared dev-preview D1 signs into the same existing account with a separate loopback session',async()=>{
 const devOrigin='http://app.localhost:2000';
 const localConfig={...config,PLAYER_MODE:'local',PLAYER_ORIGIN:devOrigin,PLAYER_LOCAL_INBOX_ENABLED:'false'};
 const localCall=(path:string,body?:unknown,headers:Record<string,string>={})=>worker.fetch(new Request(devOrigin+path,{
  method:body===undefined?'GET':'POST',headers:{...(body===undefined?{}:{'Content-Type':'application/json',Origin:devOrigin}),...headers},
  ...(body===undefined?{}:{body:JSON.stringify(body)})
 }),localConfig);
 const unauth=await localCall('/api/account/permissions');
 expect(unauth.status).toBe(401);
 const login=await localCall('/api/account/login',{email:'shared@example.invalid',password});
 expect(login.status).toBe(200);
 const localCookie=cookie(login);
 expect(localCookie).toMatch(/^fc_player_local=/);
 const session=await localCall('/api/account/session',undefined,{Cookie:localCookie});
 expect(session.status).toBe(200);
 expect((await session.json() as any).authenticated).toBe(true);
 const permissions=await localCall('/api/account/permissions',undefined,{Cookie:localCookie});
 expect(permissions.status).toBe(200);
 expect(await permissions.json()).toEqual({permissions:[],inboxUnreadCount:0,clubAuthority:{status:'available',clubKey:null,formalPresident:false,formalCoach:false,effectivePresident:false,effectiveCoach:false,coachStatus:null,capabilities:[]}});
 // Do not enable a local-only inbox or unverified registrations on the shared online pool.
 const registration=await localCall('/api/account/register',{email:'another@example.invalid',password,username:'another-user'});
 expect(registration.status).toBe(503);
});

it('expected nonproduction requests cannot dispatch to Production or accept unsupported pool claims',async()=>{
 const before=(await db.prepare('SELECT COUNT(*) AS n FROM player_sessions').first<{n:number}>())!.n;
 expect((await call('/api/account/login',{email:'shared@example.invalid',password},{'X-FA-Expected-Pool':'dev-preview'},{...config,PLAYER_MODE:'production'})).status).toBe(503);
 expect((await call('/api/world',undefined,{'X-FA-Expected-Pool':'production'})).status).toBe(503);
 expect((await db.prepare('SELECT COUNT(*) AS n FROM player_sessions').first<{n:number}>())!.n).toBe(before);
});
it('Preview retains exact Origin, Cloudflare transport, CSRF and private-cookie boundaries',async()=>{
 expect((await call('/api/account/login',{email:'shared@example.invalid',password},{Origin:'https://evil.invalid'})).status).toBe(403);
 expect((await call('/api/account/session',undefined,{'CF-Connecting-IP':''})).status).toBe(503);
 expect((await call('/api/account/session',undefined,{}, {...config,PLAYER_TRUSTED_SOURCE:undefined})).status).toBe(503);
 const signed=await call('/api/account/login',{email:'shared@example.invalid',password});const session=cookie(signed);
 expect((await call('/api/account/logout',{}, {Cookie:session,'X-CSRF-Token':'wrong'})).status).toBe(403);
});
it('Preview cannot activate the native real-mail adapter even with opt-in and a binding',async()=>{
 let sends=0;
 const r=await call('/api/account/register',{email:'new@example.invalid',password,username:'new_shared_user'}, {},{...config,PLAYER_EMAIL_DELIVERY_ENABLED:'cloudflare',PLAYER_EMAIL_FROM:'noreply@example.invalid',EMAIL:{send:async()=>{sends++}}});
 expect(r.status).toBe(503);expect(sends).toBe(0);
});
it('Dev commands immediately update the Preview world and revoked Admin writes cannot change it',async()=>{
 const {seedUnifiedOperator}=await import('./fixtures/unified-operator.ts');
 const {seedUnifiedAdminHttp}=await import('./fixtures/unified-admin-http.ts');
 const now=Math.floor(Date.now()/1000),a=await seedUnifiedOperator(db,'shared-admin','shared-admin@example.invalid',now,'b'.repeat(64));
 const b=await seedUnifiedAdminHttp(db,'shared-admin','shared-admin@example.invalid',now,'c'.repeat(64));
 const devHeaders={Cookie:a.cookie.replace('fc_player_local=','__Host-fc_player='),'X-CSRF-Token':a.csrf,'X-FA-Expected-Pool':'dev-preview','Idempotency-Key':'shared-prepare-command-0001'};
 const previewHeaders={Cookie:b.cookie.replace('fc_player_local=','__Host-fc_player=')};
 const initial=(await (await call('/api/admin/world',undefined,devHeaders)).json() as any).world;
 const prepared=await call('/api/admin/seasons/prepare',{expectedGeneration:initial.generation,expectedRevision:initial.revision},devHeaders);expect(prepared.status).toBe(200);
 const world=(await prepared.json() as any).world;
 expect(world.revision).toBe(initial.revision+1);
 expect((await (await call('/api/admin/world',undefined,previewHeaders)).json() as any).world).toEqual(world);
 expect((await (await call('/api/world')).json() as any).world.revision).toBe(world.revision);
 await db.prepare("DELETE FROM account_permissions WHERE account_id=? AND permission='admin.world.write'").bind(a.playerId).run();
 const denied=await call('/api/admin/seasons/events/domestic-calendar',{expectedGeneration:world.generation,expectedRevision:world.revision},{...devHeaders,'Idempotency-Key':'shared-denied-command-0001'});
 expect(denied.status).toBe(403);
 expect((await (await call('/api/admin/world',undefined,previewHeaders)).json() as any).world).toEqual(world);
});

it('Preview canonical sessions reject retired cookies and old digests',async()=>{
 const {seedUnifiedOperator}=await import('./fixtures/unified-operator.ts');
 const {hashText}=await import('../src/auth.ts'),{digestOpaqueToken}=await import('../src/session-tokens.ts');
 const now=Math.floor(Date.now()/1000),token='d'.repeat(64);
 const a=await seedUnifiedOperator(db,'bridge-admin','bridge-admin@example.invalid',now,token);
 const canonical='__Host-fc_player='+token,headers={'X-FC-Expected-Pool':'dev-preview','X-FA-Expected-Pool':'dev-preview'};
 expect((await call('/api/admin/session',undefined,{...headers,Cookie:canonical})).status).toBe(200);
 expect((await call('/api/admin/session',undefined,{...headers,Cookie:'__Host-fa_player='+token})).status).toBe(401);
 const old=await hashText('fa-player-csrf-v1:'+token);
 await db.prepare('UPDATE player_sessions SET csrf_digest=? WHERE token_digest=?').bind(await digestOpaqueToken(old),await digestOpaqueToken(token)).run();
 expect((await call('/api/admin/session',undefined,{...headers,Cookie:canonical})).status).toBe(401);
 await db.prepare('UPDATE player_sessions SET csrf_digest=? WHERE token_digest=?').bind(await digestOpaqueToken(a.csrf),await digestOpaqueToken(token)).run();
 const logout=await call('/api/account/logout',{}, {...headers,Cookie:canonical,'X-CSRF-Token':a.csrf});
 expect(logout.status).toBe(200);
 expect(logout.headers.get('set-cookie')).toBe('__Host-fc_player=; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');
});
