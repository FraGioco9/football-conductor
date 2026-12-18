import {digest} from './genesis.mjs';
import {openGenesis,replaySynthetic} from './runtime.mjs';

const scope='synthetic-CC-only',sha=/^[a-f0-9]{64}$/;
const need=(valid,message)=>{if(!valid)throw Error(message);};
export function decodeReplayJson(text){
 return JSON.parse(text,(key,value)=>{
  need(key!=='__proto__'&&key!=='constructor'&&key!=='prototype','Chiave JSON riservata');
  if(value&&typeof value==='object'&&Object.hasOwn(value,'$cc')){
   need(Object.keys(value).length===1&&typeof value.$cc==='string'&&
    /^(?:0|-?[1-9][0-9]*)$/.test(value.$cc),'Importo JSON non canonico');
   return BigInt(value.$cc);
  }
  return value;
 });
}

export async function makeReplayReport(input,revision){
 need(input?.schema==='ecov2-offline-replay-v1'&&input.scope===scope&&input.revision===revision,
  'Formato, perimetro o revisione del replay incompatibili');
 need(input.genesis?.scope===scope&&Array.isArray(input.commands)&&sha.test(input.expectedDigest),
  'Manifest, comandi o digest atteso mancanti');
 const initial=await openGenesis(input.genesis,{humanShare:input.humanShare??0});
 const replay=await replaySynthetic(initial,input.commands,input.expectedDigest);
 const actual=await digest(replay.state);
 const report={
  schema:'ecov2-offline-replay-report-v1',scope,revision,manifestDigest:input.genesis.manifestDigest,
  fixtureKind:initial.fixtureKind??null,humanShare:input.humanShare??0,initialDigest:await digest(initial),commandsDigest:await digest(input.commands),
  expectedDigest:input.expectedDigest,actualDigest:actual,status:replay.status,reason:replay.reason??null,
  requestedCommands:input.commands.length,receipts:Object.keys(replay.state.receipts).length,
  final:{season:replay.state.season,day:replay.state.day,revision:replay.state.revision},
  certification:'NOT_CERTIFIED',
 };
 return {...report,reportDigest:await digest(report)};
}

