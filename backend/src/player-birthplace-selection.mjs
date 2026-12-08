// BP-04/05/09/10/17: pure selection shared by Node and Worker.
export function selectBirthplace({primary,secondary=null,country='auto',regionId='auto',cityId='auto',catalog,countryWeights,rng,club=null}){
 const banks=new Map(catalog.map(bank=>[bank.code,bank.cities]));
 if(!banks.has(primary)||primary==='MCO'||(secondary!==null&&(!banks.has(secondary)||secondary===primary||secondary==='MCO')))throw Error('Invalid player nationality');
 if(club&&!banks.get(club.country)?.some(c=>c.id===club.id&&c.region_id===club.region_id))throw Error('Invalid club geography');
 if(country==='auto'&&(regionId!=='auto'||cityId!=='auto'))throw Error('Geographic override requires country');
 const weighted=(items,weights)=>{
  if(!items.length||weights.some(w=>!Number.isFinite(w)||w<0))throw Error('Invalid birthplace weights');
  const total=weights.reduce((a,b)=>a+b,0);
  if(!(total>0))throw Error('Empty birthplace weight distribution');
  const value=rng();
  if(!Number.isFinite(value)||value<0||value>=1)throw Error('Invalid birthplace draw');
  let draw=value*total;
  for(let i=0;i<items.length;i++){draw-=weights[i];if(draw<0)return items[i]}
  return items.at(-1);
 };
 let selected=country;
 if(country==='auto'){
  const local=club?.country;
  const choices=secondary?
   (local&&local!==primary&&local!==secondary?[[primary,60],[secondary,20],[local,15],[null,5]]:[[primary,70],[secondary,25],[null,5]]):
   (local&&local!==primary?[[primary,80],[local,15],[null,5]]:[[primary,95],[null,5]]);
  selected=weighted(choices,choices.map(c=>c[1]))[0];
  if(selected===null){
   const others=catalog.filter(b=>b.code!==primary&&b.code!==secondary&&b.code!==local&&b.code!=='MCO'&&b.cities.length);
   selected=weighted(others,others.map(b=>countryWeights?.[b.code]??0)).code;
  }
 }
 let cities=banks.get(selected);
 if(!cities?.length)throw Error('Invalid birthplace country');
 if(regionId!=='auto'){
  cities=cities.filter(c=>c.region_id===regionId);
  if(!cities.length)throw Error('Invalid birthplace region');
 }
 let city;
 if(cityId!=='auto')city=cities.find(c=>c.id===cityId);
 else{
  if(club&&selected===club.country){
   const buckets=[
    {weight:20,cities:cities.filter(c=>c.id===club.id)},
    {weight:40,cities:cities.filter(c=>c.id!==club.id&&c.region_id===club.region_id)},
    {weight:35,cities:cities.filter(c=>c.region_id!==club.region_id)}
   ].filter(b=>b.cities.length);
   cities=weighted(buckets,buckets.map(b=>b.weight)).cities;
  }
  city=weighted(cities,cities.map(c=>c.population**.75));
 }
 if(!city)throw Error('Invalid birthplace city');
 return {id:city.id,city:city.city,region_id:city.region_id,region:city.region,country:selected};
}
