/** Conductor Credits are whole integers in storage and on the public API. */
export const CC_DENOMINATION=Object.freeze({
 version:'cc-denomination-v2',
 baseVersion:'cc-whole-v1',
 ccPerBase:1,
});
export const MAX_BASE_FOR_PUBLIC_CC=Number.MAX_SAFE_INTEGER;

function integer(value){
 if(!Number.isSafeInteger(value))throw new RangeError('invalid_cc_integer');
 return value===0?0:value;
}

export function baseToCc(value){return integer(value);}
export function ccToBaseExact(value){return integer(value);}
export function nullableBaseToCc(value){return value===null?null:integer(value);}

export function ccRangeToBase(min,max){
 for(const n of [min,max]){
  if(n!==undefined&&integer(n)<0)throw new RangeError('invalid_cc_range');
 }
 if(min!==undefined&&max!==undefined&&min>max)throw new RangeError('invalid_cc_range');
 return {min,max,empty:false};
}
