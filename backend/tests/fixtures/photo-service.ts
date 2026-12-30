/** A photo service that never leaves the test: simulated answers of the asynchronous image API. */
import {vi} from 'vitest';

export const PHOTO_KEY='synthetic-photo-key';
/** A lossless WebP header with transparency; other sizes and no alpha make the unusual variants. */
export function webp({width=864,height=1152,alpha=1,mark=0}={}){
 const bytes=new Uint8Array(400).fill(mark),view=new DataView(bytes.buffer),text=(at:number,value:string)=>[...value].forEach((c,i)=>bytes[at+i]=c.charCodeAt(0));
 text(0,'RIFF');view.setUint32(4,bytes.length-8,true);text(8,'WEBPVP8L');view.setUint32(16,bytes.length-20,true);bytes[20]=0x2f;
 view.setUint32(21,((width-1)|((height-1)<<14)|(alpha<<28))>>>0,true);return bytes;
}
export async function sha256Of(bytes:Uint8Array<ArrayBuffer>){
 return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
}
type TaskState='in_progress'|'succeeded'|'failed'|'forgotten';
/** `start` answers the paid call; `state` is the state of every task; `file` is the finished photo. */
export function photoService({start=()=>Response.json({id:'req_0000000001',object:'image.task',status:'in_progress'},{status:202}),state='in_progress',file=webp(),url='https://img.cheapestimagen.com/g/req_0000000001/0.webp'}:
 {start?:()=>Response|Promise<Response>;state?:TaskState;file?:Uint8Array<ArrayBuffer>|(()=>Response);url?:string}={}){
 const answers={start,state,file,url};
 const mock=vi.fn(async(link:string,_init:RequestInit):Promise<Response>=>{
  if(link==='https://api.cheapestimagen.com/v1/images/generations')return answers.start();
  if(link.startsWith('https://api.cheapestimagen.com/v1/images/tasks?ids=')){
   const ids=link.split('=')[1]!.split(',');
   return Response.json(answers.state==='forgotten'?{data:[],not_found:ids}:{not_found:[],
    data:ids.map(id=>({id,object:'image.task',status:answers.state,...(answers.state==='succeeded'?{result:{data:[{url:answers.url}]}}:{})}))});
  }
  if(link===answers.url)return typeof answers.file==='function'?answers.file():new Response(answers.file);
  throw new Error('unexpected address '+link);
 });
 vi.stubGlobal('fetch',mock);
 return Object.assign(mock,{answers,paid:()=>mock.mock.calls.filter(([link])=>link.endsWith('/generations'))});
}
