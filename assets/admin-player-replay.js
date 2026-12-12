/* Admin player replay: versioned, conservative decoding and explicit intent. */
((root,factory)=>{
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 if(root.document)root.fcPlayerReplay=api;
})(typeof window==='undefined'?globalThis:window,()=>{
 'use strict';
 const fields=new Set('count seed firstName lastName primaryNationality secondaryNationality age height preferredFoot primaryPosition allowedPositions secondaryCount secondaryPositions allowedSecondaries secondaryPositionPolicy attributeDispersion goalkeeperSuitability positionRelationship developmentAptitude primarySuitability attributes club birthplaceCountry birthplaceRegion birthplaceCity'.split(' '));
 const roles=new Set('GK RB CB LB RWB LWB DM CM AM RM LM RW LW ST'.split(' '));
 const attrs=new Set('speed strength stamina agility passing technique dribbling shooting crossing tackling marking heading vision positioning decisions composure gk_reflexes gk_handling gk_positioning gk_aerial'.split(' '));
 const reasons=['unsupported_storage_version','invalid_replay_metadata','invalid_replay_options'];
 const replayKey='fcAdminGeneratorReplay',oldKey='fcAdminGeneratorOptions';
 const record=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
 const owns=(v,k)=>record(v)&&Object.hasOwn(v,k);
 const keys=(v,expected)=>record(v)&&Object.keys(v).sort().join(',')===expected;
 const seedValid=v=>typeof v==='string'&&v.length>=1&&v.length<=64&&!/[\r\n]/.test(v);
 const integer=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
 const range=(v,min,max)=>integer(v,min,max)||Array.isArray(v)&&v.length===2&&v.every(n=>integer(n,min,max))&&v[0]<=v[1];
 const list=(v,valid,max)=>Array.isArray(v)&&v.length>0&&v.length<=max&&new Set(v).size===v.length&&v.every(valid);
 const nations=new Set('ESP ARG FRA ENG POR BRA MAR BEL NED MEX COL SUI GER CRO ITA USA JPN SEN NOR URU DEN AUT IRN ECU EGY AUS CAN ALG CIV NGA TUR KOR PAR SWE RUS UKR POL HUN WAL COD GRE CMR SCO SRB SVK PAN MLI RSA VEN CHI'.split(' '));
 const nation=v=>nations.has(v);
 const role=v=>roles.has(v);
 function validOptions(v){
  if(!record(v)||Object.keys(v).some(k=>!fields.has(k)))return false;
  for(const [k,x] of Object.entries(v)){
   if(k==='seed'&&!seedValid(x))return false;
   if(k==='count'&&!integer(x,1,1000))return false;
   if(k==='secondaryCount'&&!integer(x,0,5))return false;
   if((k==='firstName'||k==='lastName')&&(typeof x!=='string'||!x.trim()||x.length>100||/[\u0000-\u001f]/.test(x)||x!==x.normalize('NFC')))return false;
   if(k==='primaryNationality'&&!nation(x))return false;
   if(k==='secondaryNationality'&&x!=='none'&&x!=='automatic'&&!nation(x)&&!list(x,nation,50))return false;
   if(k==='primaryPosition'&&!role(x))return false;
   if(['allowedPositions','secondaryPositions','allowedSecondaries'].includes(k)&&!list(x,role,k==='secondaryPositions'?5:14))return false;
   if(k==='preferredFoot'&&x!=='left'&&x!=='right'&&!(x==='both'&&v.secondaryPositionPolicy==='c01'))return false;
   if(['secondaryPositionPolicy','positionRelationship'].includes(k)&&x!=='c01')return false;
   if(k==='attributeDispersion'&&x!=='marked')return false;
   if(k==='goalkeeperSuitability'&&x!=='70-30')return false;
   if(k==='age'&&!range(x,16,19)||k==='height'&&!range(x,160,205)||k==='developmentAptitude'&&!range(x,1,99)||k==='primarySuitability'&&!range(x,1,90))return false;
   if(k==='attributes'&&(!record(x)||Object.entries(x).some(([a,n])=>!attrs.has(a)||!range(n,1,95))))return false;
   if(k==='club'&&(!keys(x,'clubId,countryId')||!['BR','DE','ENG','ES','FR','IT','NL','PT'].includes(x.countryId)||!integer(x.clubId,1,40)))return false;
   if(k==='birthplaceCountry'&&x!=='auto'&&x!=='MCO'&&!nation(x))return false;
   if(k==='birthplaceRegion'&&(typeof x!=='string'||!x.length))return false;
   if(k==='birthplaceCity'&&x!=='auto'&&!integer(x,1,Number.MAX_SAFE_INTEGER))return false;
  }
  if(v.primaryNationality&&(v.secondaryNationality===v.primaryNationality||Array.isArray(v.secondaryNationality)&&v.secondaryNationality.includes(v.primaryNationality)))return false;
  if((v.birthplaceCountry??'auto')==='auto'&&((v.birthplaceRegion??'auto')!=='auto'||(v.birthplaceCity??'auto')!=='auto'))return false;
  return true;
 }
 const blocked=(reason='invalid_replay_options')=>({version:1,status:'blocked',reason});
 function decode(envelope){
  if(!record(envelope)||envelope.version!==1)return blocked('unsupported_storage_version');
  if(keys(envelope,'reason,status,version')&&envelope.status==='blocked'&&reasons.includes(envelope.reason))return {...envelope};
  const {seedMode,replayOptions}=envelope;
  if(!validOptions(replayOptions))return blocked();
  if(seedMode==='undetermined'&&keys(envelope,'replayOptions,seedCandidate,seedMode,version')&&!owns(replayOptions,'seed')&&seedValid(envelope.seedCandidate))return {version:1,seedMode,replayOptions,seedCandidate:envelope.seedCandidate};
  if(keys(envelope,'replayOptions,seedMode,version')&&((seedMode==='automatic'&&!owns(replayOptions,'seed'))||(seedMode==='manual'&&seedValid(replayOptions.seed))))return {version:1,seedMode,replayOptions};
  return blocked('invalid_replay_metadata');
 }
 function v0(raw,effectiveSeed){
  if(!record(raw)||owns(raw,'_fcReplay'))return blocked();
  const {birthplaceEnabled,...options}=raw;
  if(owns(raw,'birthplaceEnabled')&&birthplaceEnabled!==true||!validOptions(options))return blocked();
  const {seed,...replayOptions}=options;
  if(owns(options,'seed')){
   if(effectiveSeed!==undefined&&seed!==effectiveSeed)return blocked();
   return {version:1,seedMode:'undetermined',replayOptions,seedCandidate:seed};
  }
  return {version:1,seedMode:'automatic',replayOptions};
 }
 function fromRequest(options){return validOptions(options)?{version:1,seedMode:owns(options,'seed')?'manual':'automatic',replayOptions:options}:blocked();}
 function equal(a,b){
  if(a===b)return true;
  if(Array.isArray(a)&&Array.isArray(b))return a.length===b.length&&a.every((v,i)=>equal(v,b[i]));
  return record(a)&&record(b)&&Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>owns(b,k)&&equal(a[k],b[k]));
 }
 function response(data,requested){
  if(!record(data)||owns(data.options,'_fcReplay'))return blocked();
  if(owns(data,'replay')){
   const envelope=decode(data.replay);
   if(envelope.status==='blocked')return envelope;
   if(data.summary?.seed!==undefined&&(!seedValid(data.summary.seed)||envelope.seedMode==='manual'&&envelope.replayOptions.seed!==data.summary.seed||envelope.seedMode==='undetermined'&&envelope.seedCandidate!==data.summary.seed))return blocked();
   if(requested!==undefined&&!equal(envelope,fromRequest(requested)))return blocked();
   return envelope;
  }
  // Old server preview: intent is known only for the request just made.
  if(requested===undefined)return v0(data.options,data.summary?.seed);
  if(owns(requested,'seed')&&data.summary?.seed!==undefined&&requested.seed!==data.summary.seed)return blocked();
  return fromRequest(requested);
 }
 function handoff(state){
  if(owns(state,replayKey))return decode(state[replayKey]);
  return owns(state,oldKey)?v0(state[oldKey]):null;
 }
 function historyState(state,envelope){
  const next=record(state)?{...state}:{};
  delete next[replayKey];delete next[oldKey];
  if(envelope!==null)next[replayKey]=decode(envelope);
  return Object.keys(next).length?next:null;
 }
 // A confirmed choice on this preview history entry can survive a failed
 // request or reload only if the re-authorized draft is still ambiguous and
 // has exactly the same non-seed options. Never override server V1 provenance.
 function resumeChoice(authoritative,state){
  if(authoritative.seedMode!=='undetermined')return authoritative;
  const pending=handoff(state);
  if(!pending)return authoritative;
  if(pending.status==='blocked')return pending;
  if(!['automatic','manual'].includes(pending.seedMode))return authoritative;
  const {seed,...options}=pending.replayOptions;
  return equal(options,authoritative.replayOptions)?pending:authoritative;
 }
 function choose(envelope,mode,seed){
  const current=decode(envelope);
  if(current.status==='blocked')return null;
  const {seed:ignored,...options}=current.replayOptions;
  if(mode==='automatic')return {version:1,seedMode:mode,replayOptions:options};
  if(mode==='manual'&&seedValid(seed))return {version:1,seedMode:mode,replayOptions:{...options,seed}};
  return null;
 }
 // Preserve exact server options not represented by the editable form; change
 // only values whose form representation was actually changed by the user.
 function mergeOptions(original,initial,current){
  if(equal(initial,current))return original;
  if(!record(initial)||!record(current))return current;
  const result=record(original)?{...original}:{};
  for(const key of new Set([...Object.keys(initial),...Object.keys(current)])){
   if(equal(initial[key],current[key])&&owns(initial,key)===owns(current,key))continue;
   if(!owns(current,key))delete result[key];
   else result[key]=mergeOptions(result[key],initial[key],current[key]);
  }
  return result;
 }
 const header='X-FC-Player-Replay-Version';
 const requestHeaders=(path,csrf)=>({'Content-Type':'application/json','X-CSRF-Token':csrf,...(['/api/admin/players/preview','/api/admin/players/draft'].includes(path)?{[header]:'1'}:{})});
 const strings={
  en:['Choose seed mode','Automatic','Manual','Seed candidate','Cancel','Replay unavailable. Reload or return to the generator.','Update required. Reload this page before generating again.','Generation is temporarily unavailable. Reload when service is restored.'],
  it:['Scegli modalità seed','Automatico','Manuale','Seed candidato','Annulla','Replay non disponibile. Ricarica o torna al generatore.','Aggiornamento necessario. Ricarica la pagina prima di generare.','Generazione temporaneamente non disponibile. Ricarica quando il servizio sarà ripristinato.'],
  de:['Seed-Modus wählen','Automatisch','Manuell','Seed-Kandidat','Abbrechen','Replay nicht verfügbar. Seite neu laden oder zum Generator zurückkehren.','Aktualisierung erforderlich. Lade die Seite vor der Generierung neu.','Generierung vorübergehend nicht verfügbar. Lade die Seite nach Wiederherstellung neu.'],
  es:['Elegir modo de semilla','Automática','Manual','Semilla candidata','Cancelar','Repetición no disponible. Recarga o vuelve al generador.','Actualización necesaria. Recarga la página antes de generar.','Generación temporalmente no disponible. Recarga cuando se restablezca el servicio.'],
  fr:['Choisir le mode de graine','Automatique','Manuel','Graine candidate','Annuler','Rejeu indisponible. Rechargez ou revenez au générateur.','Mise à jour nécessaire. Rechargez la page avant de générer.','Génération temporairement indisponible. Rechargez après le rétablissement du service.']
 };
 function messages(lang){const [title,automatic,manual,seed,cancel,unavailable,upgrade,freeze]=strings[String(lang||'en').slice(0,2)]||strings.en;return {title,automatic,manual,seed,cancel,unavailable,upgrade,freeze};}
 function errorKind(code,status){return status===409&&code==='players_replay_upgrade_required'?'upgrade':status===503&&code==='players_replay_temporarily_unavailable'?'freeze':null;}
 function chooseDialog(host,envelope,seedCandidate){
  const doc=host.ownerDocument,t=messages(doc.documentElement.lang);
  return new Promise(resolve=>{
   const dialog=doc.createElement('dialog');dialog.className='app-players-preview-confirm-dialog';dialog.dataset.playerReplayChoice='';
   const content=doc.createElement('div');content.className='app-players-preview-confirm-content';
   const heading=doc.createElement('h2');heading.id='player-replay-choice-heading';heading.textContent=t.title;dialog.setAttribute('aria-labelledby',heading.id);
   const label=doc.createElement('label');label.textContent=t.seed;label.htmlFor='player-replay-seed-candidate';
   const input=doc.createElement('input');input.id=label.htmlFor;input.type='text';input.autocomplete='off';input.spellcheck=false;input.maxLength=64;
   input.value=seedCandidate??envelope.seedCandidate??envelope.replayOptions?.seed??'';
   const actions=doc.createElement('div');actions.className='app-players-preview-confirm-actions';
   const button=(text,mode)=>{const b=doc.createElement('button');b.type='button';b.className='app-players-filter-trigger';b.dataset.playerReplayMode=mode;b.textContent=text;return b;};
   const auto=button(t.automatic,'automatic'),manual=button(t.manual,'manual'),cancel=button(t.cancel,'cancel');
   let result=null;
   const sync=()=>{manual.disabled=!seedValid(input.value);};
   input.addEventListener('input',sync);sync();
   for(const [b,mode] of [[auto,'automatic'],[manual,'manual']])b.addEventListener('click',()=>{result=choose(envelope,mode,input.value);if(result)dialog.close();});
   cancel.addEventListener('click',()=>dialog.close());
   dialog.addEventListener('close',()=>{dialog.remove();resolve(result);},{once:true});
   actions.append(auto,manual,cancel);content.append(heading,label,input,actions);dialog.append(content);host.append(dialog);dialog.showModal();
   // No preselected mode; focus Cancel rather than either confirmation.
   cancel.focus();
  });
 }
 return Object.freeze({seedValid,validOptions,decode,v0,fromRequest,response,handoff,historyState,resumeChoice,choose,mergeOptions,requestHeaders,messages,errorKind,chooseDialog});
});
