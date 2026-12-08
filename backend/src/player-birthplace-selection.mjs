// BP-04/05/09/10: pure selection shared by Node and Worker.
export function selectBirthplace({primary,secondary=null,country='auto',cityId='auto',catalog,countryWeights,rng}){
 const banks=new Map(catalog.map(bank=>[bank.code,bank.cities]));
 if(!banks.has(primary)||(secondary!==null&&(!banks.has(secondary)||secondary===primary)))throw Error('Invalid player nationality');
 if(country==='auto'&&cityId!=='auto')throw Error('City override requires country');
 const weighted=(items,weights)=>{
  if(!items.length||weights.some(w=>!Number.isFinite(w)||w<0))throw Error('Invalid birthplace weights');
  const total=weights.reduce((a,b)=>a+b,0);
  if(!(total>0))throw Error('Empty birthplace weight distribution');
  let draw=rng()*total;
  for(let i=0;i<items.length;i++){draw-=weights[i];if(draw<0)return items[i]}
  return items.at(-1);
 };
 let selected=country;
 if(country==='auto'){
  const draw=rng();
  if(draw<(secondary ? .70 : .95))selected=primary;
  else if(secondary&&draw<.95)selected=secondary;
  else{
   const others=catalog.filter(b=>b.code!==primary&&b.code!==secondary&&b.cities.length);
   selected=weighted(others,others.map(b=>countryWeights[b.code]??0)).code;
  }
 }
 const cities=banks.get(selected);
 if(!cities?.length)throw Error('Invalid birthplace country');
 const city=cityId==='auto'?weighted(cities,cities.map(c=>c.population**.75)):cities.find(c=>c.id===cityId);
 if(!city)throw Error('Invalid birthplace city');
 return {id:city.id,city:city.city,country:selected};
}
