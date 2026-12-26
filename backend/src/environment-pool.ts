import {ApiError} from './errors.ts';
import {requireDatabase} from './database.ts';
export interface EnvironmentConfig {DB?:unknown;PLAYER_MODE?:string;PLAYER_ORIGIN?:string;PLAYER_LAN_ORIGIN?:string;PLAYER_TRUSTED_SOURCE?:string}
function parseLocalLanOrigin(value:string):string|null{
 let parsed:URL;
 try{parsed=new URL(value)}catch{return null}
 if(parsed.protocol!=='http:'||parsed.origin!==value||parsed.pathname!=='/'||parsed.search||parsed.hash||parsed.username||parsed.password||!parsed.port)return null;
 const parts=parsed.hostname.split('.');
 if(parts.length!==4||parts.some(p=>!/^(0|[1-9][0-9]{0,2})$/.test(p)||Number(p)>255))return null;
 const [a,b]=parts.map(Number);
 if(!(a===10||(a===172&&b>=16&&b<=31)||(a===192&&b===168)))return null;
 return parsed.origin;
}
/** A label is a deployment safety check; both frontends must use this same DB. */
export async function assertEnvironmentPool(env:EnvironmentConfig,code='environment_unavailable'){
 const mode=env.PLAYER_MODE;
 if(!['local','preview','production'].includes(mode??''))return;
 const row=await requireDatabase(env.DB).prepare('SELECT pool FROM account_environment_pool WHERE id=1').first<{pool:string}>();
 if(mode==='preview'?row?.pool!=='dev-preview':row&&row.pool!==(mode==='production'?'production':'dev-preview'))throw new ApiError(503,code);
}
export async function resolveAccountConfiguration(request:Request,env:EnvironmentConfig,code:string){
 const url=new URL(request.url),origin=env.PLAYER_ORIGIN??'',mode=env.PLAYER_MODE??'';
 let trusted:URL;
 try{trusted=new URL(origin);if(trusted.origin!==origin||trusted.pathname!=='/'||trusted.search||trusted.hash||trusted.username||trusted.password)throw Error()}catch{throw new ApiError(503,code)}
 let matchedOrigin=origin,source:string;
 if(mode==='local'){
  if(trusted.protocol!=='http:'||!['localhost','127.0.0.1','[::1]','app.localhost'].includes(trusted.hostname))throw new ApiError(503,code);
  const rawLan=env.PLAYER_LAN_ORIGIN??'';
  const lanOrigin=rawLan?parseLocalLanOrigin(rawLan):null;
  if(rawLan&&!lanOrigin)throw new ApiError(503,code);
  if(url.protocol==='http:'&&url.origin===origin){
   source='local-loopback';
  }else if(lanOrigin&&url.protocol==='http:'&&url.origin===lanOrigin){
   matchedOrigin=lanOrigin;
   source='local-lan';
  }else{
   throw new ApiError(503,code);
  }
 }else{
  if(env.PLAYER_LAN_ORIGIN)throw new ApiError(503,code);
  if(!['production','preview'].includes(mode)||env.PLAYER_TRUSTED_SOURCE!=='cloudflare'||url.protocol!=='https:'||url.origin!==origin)throw new ApiError(503,code);
  const ip=request.headers.get('CF-Connecting-IP');
  if(!ip||ip.length>45||!/^[0-9a-fA-F:.]+$/.test(ip))throw new ApiError(503,code);
  source=ip;
 }
 await assertEnvironmentPool(env,code);
 return {origin:matchedOrigin,source,cookie:mode==='local'?'fc_player_local':'__Host-fc_player',flags:`${mode==='local'?'':'Secure; '}HttpOnly; SameSite=Strict; Path=/`};
}
