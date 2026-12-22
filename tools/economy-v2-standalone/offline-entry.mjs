import {decodeReplayJson,makeReplayReport} from './replay-report.mjs';
import './player-price.js';
import './player-price-ui.js';

const C=globalThis.ECOV2,E=globalThis.ECOV2_EXT;
const revision=ECOV2_BUILD_REVISION;
const byId=id=>document.getElementById(id);

function download(name,data){
 const url=URL.createObjectURL(new Blob([E.serialize(data)+'\n'],{type:'application/json'}));
 const a=document.createElement('a');a.href=url;a.download=name;a.click();
 setTimeout(()=>URL.revokeObjectURL(url),0);
}
const readiness=C.readiness();
byId('summary').textContent=JSON.stringify({revision,version:C.config.version,
 scope:readiness.scope,epoch:C.config.epoch,gate0:readiness.gate0,economy:C.config.economy},null,2);
byId('blocks').textContent=JSON.stringify(readiness.blocked,null,2);
for(const row of readiness.trace){
 const tr=document.createElement('tr');
 for(const value of [row.id,row.status]){
  const td=document.createElement('td');td.textContent=value;tr.append(td);
 }
 byId('trace').append(tr);
}
byId('export').onclick=()=>download('ecov2-draft-status.json',{...readiness,revision,economy:C.config.economy});
const file=byId('report'),start=byId('replay'),save=byId('saveReplay'),out=byId('reportText');
let report=null,running=false;
file.onchange=()=>{
 report=null;save.disabled=true;start.disabled=running||!file.files[0];out.textContent='';
};
start.onclick=async()=>{
 const selected=file.files[0];
 if(running||!selected)return;
 running=true;file.disabled=true;start.disabled=true;save.disabled=true;report=null;
 out.textContent='Verifica del replay in corso…';
 try{
  report=await makeReplayReport(decodeReplayJson(await selected.text()),revision);
  out.textContent=E.serialize(report);save.disabled=false;
 }catch(error){
  out.textContent=String(error?.message??error);
 }finally{
  running=false;file.disabled=false;start.disabled=!file.files[0];
 }
};
save.onclick=()=>{if(report)download('ecov2-replay-report.json',report);};
