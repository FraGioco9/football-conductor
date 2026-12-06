// Read-only provider preflight for the owner-only staging step. No secret
// values are requested, printed, or stored. The final deploy is separate.
import assert from 'node:assert/strict';
const token=process.env.CLOUDFLARE_API_TOKEN,account='e20c88bb42826f59efea469af0f82f96';
assert.ok(token,'Missing existing Preview API credential');
const root='https://api.cloudflare.com/client/v4/accounts/'+account+'/workers';
const get=async path=>{const x=await fetch(root+path,{headers:{Authorization:'Bearer '+token}});if(!x.ok)throw Error('Cloudflare metadata unavailable: HTTP '+x.status);const j=await x.json();if(j.success!==true)throw Error('Cloudflare metadata unavailable');return j.result};
const appId='4f5ccde2d1db4d728a3e8a3319007872',supportId='fcabac4f114a4cd297e74dce0c017274',prior='99dbd71f-9f4e-4694-b435-129d04dae2fc';
const app=await get('/workers/'+appId),s=await get('/workers/'+supportId);
assert.equal(app.name,'preview');assert.equal(s.name,'football-conductor-support-preview');
assert.equal(app.subdomain?.enabled,false);assert.equal(app.subdomain?.previews_enabled,false);assert.equal(s.subdomain?.enabled,false);assert.equal(s.subdomain?.previews_enabled,false);
const a=await get('/workers/'+appId+'/versions/latest'),d=await get('/scripts/preview/deployments');
assert.equal(a.id,prior);
assert.deepEqual(d.deployments[0].versions,[{version_id:prior,percentage:100}]);
const expected={ASSETS:'assets',DB:'d1',GMAIL_CLIENT_ID:'secret_text',GMAIL_CLIENT_SECRET:'secret_text',GMAIL_REFRESH_TOKEN:'secret_text',PLAYER_EMAIL_DELIVERY_ENABLED:'plain_text',PLAYER_EMAIL_FROM:'plain_text',PLAYER_EMAIL_PREVIEW_RECIPIENTS:'plain_text',PLAYER_MODE:'plain_text',PLAYER_ORIGIN:'plain_text',PLAYER_TRUSTED_SOURCE:'plain_text',PREVIEW_SOURCE_SHA:'plain_text',SUPPORT_ENABLED:'plain_text',SUPPORT_INTERNAL_TOKEN:'secret_text',SUPPORT_SERVICE:'service'};
assert.deepEqual(Object.fromEntries(a.bindings.map(b=>[b.name,b.type])),expected);
const binding=name=>a.bindings.find(b=>b.name===name);
assert.equal(binding('DB').database_id??binding('DB').id,'49fd05a0-47c1-4861-a9ca-1852e2ab11a7');
assert.equal(binding('PLAYER_MODE').text,'preview');assert.equal(binding('PLAYER_ORIGIN').text,'https://app.preview.footballconductor.com');assert.equal(binding('SUPPORT_ENABLED').text,'false');assert.equal(binding('SUPPORT_SERVICE').service,'football-conductor-support-preview');
const sv=await get('/workers/'+supportId+'/versions/latest');
assert.equal(sv.id,'71ecb252-4b38-4a67-af1e-b22c09cee60d');
for(const name of ['SUPPORT_ENABLED','SUPPORT_INGRESS_ENABLED','SUPPORT_PREVIEW_INGRESS_ENABLED','SUPPORT_SEND_ENABLED','SUPPORT_MAINTENANCE_ENABLED'])assert.equal(sv.bindings.find(b=>b.name===name)?.text,'false');
console.log('Preview source/version, all 15 binding types and disabled Support metadata verified; stage only.');
