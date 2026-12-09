// BP-17K/L/N. Caller supplies a dedicated seeded RNG and the existing compatibility predicate.
export const PLAYABLE_NATIONALITIES = Object.freeze(['BRA','GER','ENG','ESP','FRA','ITA','NED','POR']);
export function selectContextNationality({clubCountry,countries,compatible,rng,primary='automatic',secondary='automatic'}){
 const codes=countries.map(c=>typeof c==='string'?c:c.code);
 const valid=new Set(codes);
 if(!PLAYABLE_NATIONALITIES.includes(clubCountry)||!valid.has(clubCountry)||valid.size!==codes.length)throw Error('Invalid club nationality context');
 const auto=v=>v==null||v==='automatic';
 const draw=()=>{const v=rng();if(!Number.isFinite(v)||v<0||v>=1)throw Error('Invalid nationality draw');return v;};
 const pick=(items,weight=()=>1)=>{
  if(!items.length)throw Error('Empty nationality pool');
  const weights=items.map(weight);let n=draw()*weights.reduce((a,b)=>a+b,0);
  for(let i=0;i<items.length;i++){n-=weights[i];if(n<0)return items[i];}
  return items.at(-1);
 };
 const foreign=codes.filter(c=>c!==clubCountry);
 const allowedPrimary=c=>auto(secondary)||secondary==='none'||Array.isArray(secondary)?!Array.isArray(secondary)||!secondary.includes(c):c!==secondary;
 let p=primary,mandatory=false;
 if(auto(p)){
  const pools=[
   {weight:70,items:[clubCountry].filter(allowedPrimary),uniform:true},
   {weight:10,items:foreign.filter(c=>compatible(c,clubCountry)&&allowedPrimary(c)),uniform:true,mandatory:true},
   {weight:10,items:foreign.filter(c=>PLAYABLE_NATIONALITIES.includes(c)&&allowedPrimary(c))},
   {weight:10,items:foreign.filter(c=>!PLAYABLE_NATIONALITIES.includes(c)&&allowedPrimary(c))}
  ].filter(x=>x.items.length);
  const pool=pick(pools,x=>x.weight);
  p=pick(pool.items,c=>pool.uniform?1:compatible(c,clubCountry)?3:1);
  mandatory=!!pool.mandatory;
 }
 if(!valid.has(p))throw Error('Invalid primary nationality');
 let s=null;
 if(secondary==='none')s=null;
 else if(Array.isArray(secondary)){
  if(!secondary.length||new Set(secondary).size!==secondary.length||secondary.some(c=>!valid.has(c)||c===p))throw Error('Invalid secondary nationality set');
  s=pick(secondary);
 }else if(!auto(secondary)){
  if(!valid.has(secondary)||secondary===p)throw Error('Invalid secondary nationality');
  s=secondary;
 }else if(mandatory)s=clubCountry;
 else if(draw()<.1){
  const pool=codes.filter(c=>c!==p&&compatible(p,c));
  if(pool.length)s=pick(pool);
 }
 return {primary:p,secondary:s};
}
