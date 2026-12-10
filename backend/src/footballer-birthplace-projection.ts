export interface FootballerBirthplace {
 readonly id:number;
 readonly city:string;
 readonly region_id:string;
 readonly region:string;
 readonly country:string;
}
export function projectFootballerBirthplace(value:unknown):FootballerBirthplace|null{
 if(value==null)return null;
 if(typeof value!=='object'||Array.isArray(value))throw new TypeError('invalid_birthplace');
 const p=value as Record<string,unknown>;
 const text=(key:string):string=>{
  const v=p[key];
  if(typeof v!=='string'||!v.length||v.trim()!==v||v.normalize('NFC')!==v)throw new TypeError('invalid_birthplace_'+key);
  return v;
 };
 if(typeof p.id!=='number'||!Number.isSafeInteger(p.id)||p.id<1)throw new TypeError('invalid_birthplace_id');
 const country=text('country'),region_id=text('region_id');
 if(!/^[A-Z]{3}$/.test(country)||!region_id.startsWith(country+'-'))throw new TypeError('invalid_birthplace_geography');
 return Object.freeze({id:p.id,city:text('city'),region_id,region:text('region'),country});
}
