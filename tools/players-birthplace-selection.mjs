// GeoNames ISO alpha-2 mapping for canonical football nationality codes.
export const GEO_COUNTRIES = Object.freeze(Object.fromEntries(
'ESP:ES ARG:AR FRA:FR ENG:GB POR:PT BRA:BR MAR:MA BEL:BE NED:NL MEX:MX COL:CO SUI:CH GER:DE CRO:HR ITA:IT USA:US JPN:JP SEN:SN NOR:NO URU:UY DEN:DK AUT:AT IRN:IR ECU:EC EGY:EG AUS:AU CAN:CA ALG:DZ CIV:CI NGA:NG TUR:TR KOR:KR PAR:PY SWE:SE RUS:RU UKR:UA POL:PL HUN:HU WAL:GB COD:CD GRE:GR CMR:CM SCO:GB SRB:RS SVK:SK PAN:PA MLI:ML RSA:ZA VEN:VE CHI:CL'.split(' ').map(pair=>pair.split(':'))
));
export const GB_ADMIN1 = Object.freeze({ENG:'ENG',SCO:'SCT',WAL:'WLS'});
export function cityQuota(rank) {
 if (!Number.isSafeInteger(rank)||rank<1) throw Error('Invalid nationality rank');
 return rank<=20?300:rank<=30?200:rank<=40?100:rank<=50?50:25;
}
export function selectCities(rows, country, rank) {
 const iso=GEO_COUNTRIES[country];
 if (!iso) throw Error('Unmapped nationality: '+country);
 const unique=new Map();
 for(const row of rows) {
  const f=row.split('\t');
  if(f[6]!=='P'||f[8]!==iso|| (iso==='GB'&&f[10]!==GB_ADMIN1[country])) continue;
  if(!['PPL','PPLA','PPLA2','PPLA3','PPLA4','PPLA5','PPLC','PPLG'].includes(f[7])) continue;
  const id=Number(f[0]), population=Number(f[14]), city=f[1]?.normalize('NFC').trim();
  if(!Number.isSafeInteger(id)||id<=0||!Number.isSafeInteger(population)||population<=0||!city) continue;
  const item={id,city,population};
  const previous=unique.get(id);
  if(previous&&(previous.city!==city||previous.population!==population)) throw Error('Conflicting GeoNames ID '+id);
  unique.set(id,item);
 }
 return [...unique.values()].sort((a,b)=>b.population-a.population||a.id-b.id).slice(0,cityQuota(rank));
}
