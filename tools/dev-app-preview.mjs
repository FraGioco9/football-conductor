// Canonical local site/app preview. An explicit --lan opt-in opens a second
// listener pinned to one owned private interface while the Worker stays on loopback.
import { createPreviewServer } from "./dev-standings-preview.mjs";
import { validateLanAddress } from "./dev.mjs";
if (process.argv.length !== 2) throw Error("DEV app preview accepts no CLI flags");
const lanAddress=process.env.FC_DEV_LAN==='1'
  ? validateLanAddress(process.env.FC_DEV_LAN_HOST) : null;

// Keep the canonical separate loopback origins unchanged, including local APIs.
createPreviewServer({subdomains:true}).listen(2000, "127.0.0.1", () => {
  process.stdout.write("Site: http://localhost:2000/\nApp: http://app.localhost:2000/dashboard\nCompetitions: http://app.localhost:2000/competitions\nHistory DEV preview: http://app.localhost:2000/competitions/it-1/history?season=4\n");
});
// LAN uses a single pinned RFC1918 origin and proxies public, player, and admin APIs
// to the loopback Worker, including the Admin-only local DEV tools. Only the DEV
// operator and the local delivery inbox stay loopback-only.
if(lanAddress){
 createPreviewServer({subdomains:false,lanHost:lanAddress}).listen(2000,lanAddress,()=>{
  process.stdout.write('LAN app & API: http://'+lanAddress+':2000/dashboard | http://'+lanAddress+':2000/account/login\n');
 });
}
