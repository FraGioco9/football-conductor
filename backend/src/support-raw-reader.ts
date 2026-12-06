import {SUPPORT_LIMITS} from './support-mail-policy.ts';

// Bounded collection at the inbound boundary. No decoding or MIME parsing.
// The upstream runtime may already have allocated an individual chunk.
export async function readSupportRaw(stream:ReadableStream<Uint8Array>,declaredSize?:number):Promise<Uint8Array>{
 const max=SUPPORT_LIMITS.rawBytes;
 if(declaredSize!==undefined&&(!Number.isSafeInteger(declaredSize)||declaredSize<1||declaredSize>max))
  throw Error('support_raw_limit');
 const reader=stream.getReader();
 const chunks:Uint8Array[]=[];
 let total=0,reads=0;
 try{
  for(;;){
   const item=await reader.read();
   if(item.done)break;
   if(++reads>65536||!(item.value instanceof Uint8Array)||item.value.byteLength>max-total)
    throw Error('support_raw_limit');
   if(declaredSize!==undefined&&item.value.byteLength>declaredSize-total)throw Error('support_raw_size_mismatch');
   if(item.value.byteLength){chunks.push(item.value.slice());total+=item.value.byteLength}
  }
  if(!total||(declaredSize!==undefined&&total!==declaredSize))throw Error('support_raw_size_mismatch');
  const raw=new Uint8Array(total);
  let offset=0;
  for(const chunk of chunks){raw.set(chunk,offset);offset+=chunk.byteLength}
  return raw;
 }catch(error){
  try{await reader.cancel()}catch{/* Do not expose provider details. */}
  throw error instanceof Error&&/^support_raw_(?:limit|size_mismatch)$/.test(error.message)?error:Error('support_raw_unavailable');
 }finally{reader.releaseLock()}
}
