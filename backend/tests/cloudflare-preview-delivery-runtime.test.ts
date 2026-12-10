import {beforeAll,beforeEach,afterEach,it,expect,vi} from 'vitest';
import {env} from 'cloudflare:workers';
import {applyD1Migrations} from 'cloudflare:test';
import worker from '../src/index.ts';
import {nativeSupportReplyTransport} from '../src/support-reply-transport.ts';
import type {Database} from '../src/database.ts';
const binding=env as any,db=binding.DB as Database,origin='https://app.preview.footballconductor.com';
const config={...binding,PLAYER_LOCAL_INBOX_ENABLED:'false',PLAYER_MODE:'preview',PLAYER_TRUSTED_SOURCE:'cloudflare',PLAYER_ORIGIN:origin,
 PLAYER_EMAIL_DELIVERY_ENABLED:'cloudflare-preview',PLAYER_EMAIL_FROM:'notifications@footballconductor.com',
 PLAYER_EMAIL_PREVIEW_RECIPIENTS:'tester@example.invalid',EMAIL:{send:vi.fn(async(_message:{to:string;from:string;subject:string;text:string;html:string})=>({messageId:'synthetic'}))},
 // Legacy credentials present deliberately: new mode must not fall back to Gmail.
 GMAIL_CLIENT_ID:'synthetic-client',GMAIL_CLIENT_SECRET:'synthetic-secret',GMAIL_REFRESH_TOKEN:'synthetic-refresh'};
const password='synthetic-cloudflare-player-password-2026';
const call=(path:string,body:unknown,configuration=config)=>worker.fetch(new Request(configuration.PLAYER_ORIGIN+path,{
 method:'POST',headers:{Origin:configuration.PLAYER_ORIGIN,'CF-Connecting-IP':'192.0.2.45','Content-Type':'application/json','Accept-Language':'it'},body:JSON.stringify(body)}),configuration);
beforeAll(async()=>{await applyD1Migrations(db,binding.TEST_MIGRATIONS);await db.prepare("INSERT INTO account_environment_pool VALUES(1,'dev-preview',1)").run()});
beforeEach(async()=>{await db.batch([db.prepare('DELETE FROM player_one_time_tokens'),db.prepare('DELETE FROM player_sessions'),
 db.prepare('DELETE FROM player_admin_operator_links'),db.prepare('DELETE FROM account_permissions'),db.prepare('DELETE FROM player_accounts'),db.prepare('DELETE FROM player_auth_throttles')])});
afterEach(()=>{vi.restoreAllMocks();config.EMAIL.send.mockReset();config.EMAIL.send.mockResolvedValue({messageId:'synthetic'})});
it('uses the configured Cloudflare Preview binding through real registration, one-time verification and password recovery',async()=>{
 const links:string[]=[];
 const transport=vi.spyOn(globalThis,'fetch').mockRejectedValue(Error('no_external_calls'));
 config.EMAIL.send.mockImplementation(async (message:{to:string;from:string;subject:string;text:string;html:string})=>{
  expect(message.from).toBe('notifications@footballconductor.com');expect(message.to).toBe('tester@example.invalid');
  links.push(message.text.match(/https:\/\/[^\s]+/)![0]);
  return {messageId:'synthetic'};
 });
 const created=await call('/api/account/register',{email:'tester@example.invalid',password,username:'Cloudflare_Tester'});
 expect(created.status,JSON.stringify(await created.clone().json())).toBe(202);expect(await created.json()).toEqual({accepted:true,verificationRequired:true});
 const verify=new URL(links[0]);expect(verify.origin).toBe(origin);expect(verify.pathname).toBe('/account/verify-email');expect(verify.searchParams.get('lang')).toBe('it');
 const token=verify.searchParams.get('token')!;
 expect((await db.prepare('SELECT token_digest FROM player_one_time_tokens').first<{token_digest:string}>())?.token_digest).not.toBe(token);
 expect((await call('/api/account/verify-email',{token})).status).toBe(200);
 expect((await call('/api/account/verify-email',{token})).status).toBe(400);
 const login=await call('/api/account/login',{email:'tester@example.invalid',password});expect(login.status).toBe(200);
 const cookie=login.headers.get('set-cookie')!.split(';')[0];
 expect((await call('/api/account/password-reset/request',{email:'tester@example.invalid'})).status).toBe(202);
 const reset=new URL(links[1]);expect(reset.pathname).toBe('/account/recover');expect(reset.searchParams.get('lang')).toBe('it');
 const resetBody={token:reset.searchParams.get('token'),newPassword:password+'-new'};
 expect((await call('/api/account/password-reset/complete',resetBody)).status).toBe(200);
 expect((await call('/api/account/password-reset/complete',resetBody)).status).toBe(400);
 expect((await worker.fetch(new Request(origin+'/api/account/session',{headers:{'CF-Connecting-IP':'192.0.2.45',Cookie:cookie}}),config)).status).toBe(401);
 expect((await db.prepare('SELECT COUNT(*) AS n FROM account_permissions').first<{n:number}>())?.n).toBe(0);
 expect(config.EMAIL.send).toHaveBeenCalledTimes(2);expect(transport).not.toHaveBeenCalled();
});
it('removes pending registration for blocked recipients and binding failure',async()=>{
 const transport=vi.spyOn(globalThis,'fetch').mockRejectedValue(Error('no_external_calls'));
 config.EMAIL.send.mockRejectedValue(Error('private-provider-response'));
 const failed=await call('/api/account/register',{email:'other@example.invalid',password,username:'No_CF_Delivery'});
 expect(failed.status).toBe(503);expect(await failed.json()).toEqual({error:{code:'verification_unavailable'}});
 expect((await db.prepare("SELECT count(*) AS n FROM player_accounts WHERE username='No_CF_Delivery'").first<{n:number}>())?.n).toBe(0);
 expect((await call('/api/account/register',{email:'tester@example.invalid',password,username:'Failed_CF_Delivery'})).status).toBe(503);
 expect((await db.prepare("SELECT count(*) AS n FROM player_accounts WHERE username='Failed_CF_Delivery'").first<{n:number}>())?.n).toBe(0);
 expect((await db.prepare('SELECT count(*) AS n FROM player_one_time_tokens').first<{n:number}>())?.n).toBe(0);
 expect(config.EMAIL.send).toHaveBeenCalledTimes(1);expect(transport).not.toHaveBeenCalled();
});
it('never activates Cloudflare Preview from local or Production configurations or absent recipient approval',async()=>{
 const transport=vi.spyOn(globalThis,'fetch').mockRejectedValue(Error('no_external_calls'));
 for(const extra of [{PLAYER_MODE:'local',PLAYER_ORIGIN:'http://app.localhost:2000'},{PLAYER_MODE:'production'},
  {PLAYER_EMAIL_PREVIEW_RECIPIENTS:''},{PLAYER_EMAIL_FROM:'support@footballconductor.com'}]){
  expect((await call('/api/account/register',{email:'blocked@example.invalid',password,username:'Blocked_CF'},{...config,...extra})).status).toBe(503);
 }
 expect(transport).not.toHaveBeenCalled();expect(config.EMAIL.send).not.toHaveBeenCalled();
});

it('isolates transactional and support senders even when both bindings are present',async()=>{
 const transport=vi.spyOn(globalThis,'fetch').mockRejectedValue(Error('no_external_calls'));
 const supportSend=vi.fn(async(_message:unknown)=>({messageId:'synthetic-support'}));
 const both={...config,SUPPORT_SEND_ENABLED:'true',SUPPORT_SEND_CERTIFIED:'true',
  SUPPORT_SEND_FROM:'support@footballconductor.com',SUPPORT_SEND_PREVIEW_RECIPIENTS:'tester@example.invalid',
  SUPPORT_EMAIL:{send:supportSend}};
 const registered=await call('/api/account/register',{email:'tester@example.invalid',password,username:'Separate_Mail'},both);
 expect(registered.status).toBe(202);
 expect(config.EMAIL.send).toHaveBeenCalledTimes(1);
 expect(config.EMAIL.send.mock.calls[0][0].from).toBe('notifications@footballconductor.com');
 expect(supportSend).not.toHaveBeenCalled();
 const support=nativeSupportReplyTransport(both,'preview')!;
 expect(await support.send({from:'support@footballconductor.com',to:'tester@example.invalid',subject:'Re: Help',text:'Hi',inReplyTo:null})).toEqual({state:'ACCEPTED',providerId:'synthetic-support'});
 expect(supportSend).toHaveBeenCalledTimes(1);
 expect(supportSend.mock.calls[0][0]).toMatchObject({from:'support@footballconductor.com',to:'tester@example.invalid'});
 expect(config.EMAIL.send).toHaveBeenCalledTimes(1);
 expect(transport).not.toHaveBeenCalled();
});

it('never substitutes the other email binding when the intended binding is absent',async()=>{
 const transport=vi.spyOn(globalThis,'fetch').mockRejectedValue(Error('no_external_calls'));
 const supportSend=vi.fn(async(_message:unknown)=>({messageId:'synthetic-support'}));
 const both={...config,SUPPORT_SEND_ENABLED:'true',SUPPORT_SEND_CERTIFIED:'true',
  SUPPORT_SEND_FROM:'support@footballconductor.com',SUPPORT_SEND_PREVIEW_RECIPIENTS:'tester@example.invalid',
  SUPPORT_EMAIL:{send:supportSend}};
 const failed=await call('/api/account/register',{email:'tester@example.invalid',password,username:'Wrong_Mail_Binding'},{...both,EMAIL:undefined});
 expect(failed.status).toBe(503);
 expect(await failed.json()).toEqual({error:{code:'verification_unavailable'}});
 expect(nativeSupportReplyTransport({...both,SUPPORT_EMAIL:undefined},'preview')).toBeUndefined();
 expect(config.EMAIL.send).not.toHaveBeenCalled();
 expect(supportSend).not.toHaveBeenCalled();
 expect(transport).not.toHaveBeenCalled();
});


it('rejects retired Gmail mode even with legacy credentials and native binding present',async()=>{
 const transport=vi.spyOn(globalThis,'fetch').mockRejectedValue(Error('no_external_calls'));
 const retired={...config,PLAYER_EMAIL_DELIVERY_ENABLED:'gmail-preview',PLAYER_EMAIL_FROM:'notifications@gmail.com'};
 const created=await call('/api/account/register',{email:'tester@example.invalid',password,username:'Retired_Mail_Mode'},retired);
 expect(created.status).toBe(503);
 expect(await created.json()).toEqual({error:{code:'verification_unavailable'}});
 const reset=await call('/api/account/password-reset/request',{email:'tester@example.invalid'},retired);
 expect(reset.status).toBe(503);
 expect(await reset.json()).toEqual({error:{code:'reset_unavailable'}});
 expect((await db.prepare("SELECT count(*) AS n FROM player_accounts WHERE username='Retired_Mail_Mode'").first<{n:number}>())?.n).toBe(0);
 expect(config.EMAIL.send).not.toHaveBeenCalled();expect(transport).not.toHaveBeenCalled();
});
