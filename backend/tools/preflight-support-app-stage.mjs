// Read-only provider preflight for the owner-only staging step. No secret
// values are requested, printed, or stored. The final deploy is separate.
import assert from 'node:assert/strict';
const token=process.env.CLOUDFLARE_API_TOKEN,account='e20c88bb42826f59efea469af0f82f96';
assert.ok(token,'Missing existing Preview API credential');
const root='https://api.cloudflare.com/client/v4/accounts/'+account+'/workers';
const get=async path=>{const x=await fetch(root+path,{headers:{Authorization:'Bearer '+token}});if(!x.ok)throw Error('Cloudflare metadata unavailable: HTTP '+x.status);const j=await x.json();if(j.success!==true)throw Error('Cloudflare metadata unavailable');return j.result};
const appId='4f5ccde2d1db4d728a3e8a3319007872',supportId='fcabac4f114a4cd297e74dce0c017274',prior='27b019dc-ca94-43ef-b48a-8351979fa9a0';
const app=await get('/workers/'+appId),s=await get('/workers/'+supportId);
assert.equal(app.name,'preview');assert.equal(s.name,'football-conductor-support-preview');
assert.equal(app.subdomain?.enabled,false);assert.equal(app.subdomain?.previews_enabled,false);assert.equal(s.subdomain?.enabled,false);assert.equal(s.subdomain?.previews_enabled,false);
const a=await get('/workers/'+appId+'/versions/latest'),d=await get('/scripts/preview/deployments');
assert.equal(a.id,prior);
assert.deepEqual(d.deployments[0].versions,[{version_id:prior,percentage:100}]);
const expected={ASSETS:'assets',DB:'d1',EMAIL:'send_email',PLAYER_EMAIL_DELIVERY_ENABLED:'plain_text',PLAYER_EMAIL_FROM:'plain_text',PLAYER_EMAIL_PREVIEW_RECIPIENTS:'plain_text',PLAYER_MODE:'plain_text',PLAYER_ORIGIN:'plain_text',PLAYER_TRUSTED_SOURCE:'plain_text',PREVIEW_SOURCE_SHA:'plain_text',SUPPORT_ADMIN_ACTOR_ID:'plain_text',SUPPORT_ENABLED:'plain_text',SUPPORT_INTERNAL_TOKEN:'secret_text',SUPPORT_SERVICE:'service'};
assert.deepEqual(Object.fromEntries(a.bindings.map(b=>[b.name,b.type])),expected);
const binding=name=>a.bindings.find(b=>b.name===name);
assert.equal(binding('PREVIEW_SOURCE_SHA')?.text,'1d45000ae33e13eb35bff639cf24fc3736e4dfb9');
assert.equal(binding('PLAYER_EMAIL_DELIVERY_ENABLED')?.text,'cloudflare-preview');
assert.equal(binding('PLAYER_EMAIL_FROM')?.text,'notifications@footballconductor.com');
assert.equal(binding('EMAIL')?.type,'send_email');
assert.equal(a.bindings.length,14);
assert.equal(binding('PLAYER_TRUSTED_SOURCE')?.text,'cloudflare');
assert.ok(!a.bindings.some(b=>b.name.startsWith('GMAIL_')),'Retired Gmail binding present in active version');
assert.equal(binding('DB').database_id??binding('DB').id,'49fd05a0-47c1-4861-a9ca-1852e2ab11a7');
assert.equal(binding('PLAYER_MODE').text,'preview');assert.equal(binding('PLAYER_ORIGIN').text,'https://app.preview.footballconductor.com');assert.equal(binding('SUPPORT_ADMIN_ACTOR_ID').text,'869947cb-8223-42ea-924e-0de1fe21f4db');assert.equal(binding('SUPPORT_ENABLED').text,'true');assert.equal(binding('SUPPORT_SERVICE').service,'football-conductor-support-preview');
const sv=await get('/workers/'+supportId+'/versions/latest');
assert.equal(sv.id,'91e7d5be-6474-43b3-b34e-d47555ef0cf0');
const sd=await get('/scripts/football-conductor-support-preview/deployments');
assert.deepEqual(sd.deployments[0].versions,[{version_id:sv.id,percentage:100}]);
const supportVar=name=>sv.bindings.find(b=>b.name===name)?.text;
assert.equal(supportVar('SUPPORT_ENABLED'),'true');
for(const name of ['SUPPORT_INGRESS_ENABLED','SUPPORT_PREVIEW_INGRESS_ENABLED','SUPPORT_SEND_ENABLED','SUPPORT_SEND_CERTIFIED','SUPPORT_MAINTENANCE_ENABLED','SUPPORT_MAINTENANCE_CERTIFIED','SUPPORT_INGRESS_CERTIFIED'])assert.equal(supportVar(name),'false');
assert.equal(sv.bindings.some(b=>b.name==='SUPPORT_EMAIL'),false);
// BR-10A final native-only staging: preserve the approved sender, recipient and 14-binding inventory.
// No address is checked into source, copied to artifacts or logged unmasked.
const recipient=binding('PLAYER_EMAIL_PREVIEW_RECIPIENTS')?.text;
assert.ok(typeof recipient==='string'&&recipient.length<=254&&recipient===recipient.trim().toLowerCase()&&/^[a-z0-9.!#$%&'*+\/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.[a-z]{2,}$/.test(recipient),'Invalid single approved recipient');
// Recipient remains private; this standalone preflight prints no address.
assert.ok(JSON.stringify(binding('EMAIL')?.allowed_sender_addresses)===JSON.stringify(['notifications@footballconductor.com']),'Active sender restriction drift');
assert.ok(JSON.stringify(binding('EMAIL')?.allowed_destination_addresses)===JSON.stringify([recipient]),'Active destination restriction drift');
const destinations=await fetch('https://api.cloudflare.com/client/v4/accounts/'+account+'/email/routing/addresses',{headers:{Authorization:'Bearer '+token}});
assert.ok(destinations.ok,'Cannot verify approved destination (read permission required)');
const dest=await destinations.json();
assert.ok(dest.success===true&&Array.isArray(dest.result)&&dest.result.some(x=>x.email===recipient&&x.verified),'Approved destination not verified');
console.log('Native Preview verified: exact 14 bindings, restricted delivery, unchanged Support; read-only.');
