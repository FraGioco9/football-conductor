/** The one service that draws player photos: CheapestImagen, asynchronous mode.
 * No retry and no second provider. The key and the prompt never reach a log or an answer. */

const API='https://api.cheapestimagen.com/v1/images/';
const IMAGE_HOST='img.cheapestimagen.com';
const REQUEST=Object.freeze({model:'gpt-image-2.6',size:'864x1152',quality:'auto',background:'transparent',
 output_format:'webp',output_compression:100,response_format:'url',n:1,async:true});
/** The original must fit, encoded, in the Photo Review answer. */
export const REVIEW_PHOTO_MAX_BYTES=4*1024*1024;
const TASKS_PER_READ=100;

export type RefusalReason='key'|'credits'|'busy'|'request'|'account'|'duplicate';
/** The service answered that it did not start this photo; any other error leaves that unknown. */
export class PhotoRefusal extends Error {
 constructor(public readonly reason:RefusalReason){super('photo_refused_'+reason)}
}
const REFUSALS:Record<number,RefusalReason>={400:'request',401:'key',402:'credits',403:'account',409:'duplicate',413:'request',429:'busy'};

/** Asks for one photo and returns its task. The same `idempotencyKey` can never pay for two photos. */
export async function startPhoto(key:string,prompt:string,idempotencyKey:string):Promise<string>{
 const response=await fetch(API+'generations',{method:'POST',redirect:'manual',signal:AbortSignal.timeout(30_000),
  headers:{Authorization:'Bearer '+key,'Content-Type':'application/json','Idempotency-Key':idempotencyKey},
  body:JSON.stringify({...REQUEST,prompt})});
 const reason=REFUSALS[response.status];
 if(reason){await response.body?.cancel();throw new PhotoRefusal(reason)}
 const id=response.status===202?((await response.json()) as {id?:unknown}|null)?.id:null;
 if(typeof id!=='string'||!/^req_[0-9a-zA-Z]{8,64}$/.test(id))throw new Error('photo_answer_unknown');
 return id;
}

export type PhotoTask={state:'running'|'failed'|'unknown'}|{state:'ready';url:string};

/** Reading the state is free and starts nothing. Tasks missing from the answer are left out. */
export async function readPhotoTasks(key:string,ids:readonly string[]):Promise<Map<string,PhotoTask>>{
 const tasks=new Map<string,PhotoTask>();
 for(let start=0;start<ids.length;start+=TASKS_PER_READ){
  const response=await fetch(API+'tasks?ids='+ids.slice(start,start+TASKS_PER_READ).join(','),
   {redirect:'manual',signal:AbortSignal.timeout(15_000),headers:{Authorization:'Bearer '+key}});
  if(!response.ok)throw new Error('photo_tasks_unavailable');
  const {data,not_found}=(await response.json()) as {data:{id:string;status:string;result?:{data?:{url?:unknown}[]}}[];not_found?:string[]};
  for(const task of data){
   const url=task.result?.data?.[0]?.url;
   if(task.status==='succeeded')tasks.set(task.id,typeof url==='string'?{state:'ready',url}:{state:'failed'});
   else tasks.set(task.id,{state:task.status==='failed'?'failed':'running'});
  }
  for(const id of not_found??[])tasks.set(id,{state:'unknown'});
 }
 return tasks;
}

/** The original file, or null when the answer can never become a photo. Network problems throw. */
export async function downloadPhoto(link:string):Promise<Uint8Array<ArrayBuffer>|null>{
 const url=URL.canParse(link)?new URL(link):null;
 if(url?.protocol!=='https:'||url.host!==IMAGE_HOST)return null;
 // No key here: the link is public and short-lived.
 const response=await fetch(url.href,{redirect:'manual',signal:AbortSignal.timeout(30_000)});
 if(!response.ok||!response.body)throw new Error('photo_download_unavailable');
 const chunks:Uint8Array[]=[];
 let size=0;
 for await(const chunk of response.body as unknown as AsyncIterable<Uint8Array>){
  size+=chunk.length;
  if(size>REVIEW_PHOTO_MAX_BYTES)return null;
  chunks.push(chunk);
 }
 const bytes=new Uint8Array(size);
 let at=0;
 for(const chunk of chunks){bytes.set(chunk,at);at+=chunk.length}
 return bytes;
}
