import type {WorldV1} from './types.ts';

const daySeconds=86_400;
const seasonDays=56;

export function playerMarketWindow(day:number){
 if(day>=1&&day<13)return {opensOnDay:1,closesOnDay:13};
 if(day>=32&&day<35)return {opensOnDay:32,closesOnDay:35};
 return null;
}

function readEpoch(config:string,generation:string){
 let anchor:unknown;
 try{anchor=JSON.parse(config)}catch{return null;}
 if(!anchor||typeof anchor!=='object'||Array.isArray(anchor))return null;
 const {worldGeneration,seasonOneDayOneUtc}=anchor as Record<string,unknown>;
 if(worldGeneration!==generation||typeof seasonOneDayOneUtc!=='string'||
    !/^\d{4}-\d{2}-\d{2}T00:00:00Z$/.test(seasonOneDayOneUtc))return null;
 const date=Date.parse(seasonOneDayOneUtc);
 if(!Number.isFinite(date)||new Date(date).toISOString()!==seasonOneDayOneUtc.replace('Z','.000Z'))return null;
 return date/1000;
}

/** C3 uses the approved UTC season anchor, never the time of a manual calendar advance. */
export function readPlayerMarketClock(world:WorldV1,now:number,config?:string){
 if(config===undefined)return {status:'unconfigured'} as const;
 const epoch=readEpoch(config,world.generation);
 if(epoch===null)return {status:'unavailable'} as const;
 const seasonOffset=(world.seasonNumber-1)*seasonDays;
 const elapsedDays=Math.floor((now-epoch)/daySeconds);
 if(world.phase!=='active'||!Number.isSafeInteger(now)||elapsedDays!==seasonOffset+world.day-1)
  return {status:'out_of_sync'} as const;
 const window=playerMarketWindow(world.day);
 if(!window)return {status:'verified',window:null} as const;
 const start=epoch+seasonOffset*daySeconds;
 return {status:'verified',window:{
  opensAtUtc:new Date((start+(window.opensOnDay-1)*daySeconds)*1000).toISOString(),
  closesAtUtc:new Date((start+(window.closesOnDay-1)*daySeconds)*1000).toISOString()
 }} as const;
}
