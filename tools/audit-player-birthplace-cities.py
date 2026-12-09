"""Read-only audit of all canonical birthplace records; optional fresh GeoNames metadata."""
import argparse, collections, concurrent.futures, hashlib, io, json, math, pathlib, re, unicodedata, urllib.request, zipfile

ROOT = pathlib.Path("data/players/birthplaces")
ISO = dict(x.split(":") for x in "ESP:ES ARG:AR FRA:FR ENG:GB POR:PT BRA:BR MAR:MA BEL:BE NED:NL MEX:MX COL:CO SUI:CH GER:DE CRO:HR ITA:IT USA:US JPN:JP SEN:SN NOR:NO URU:UY DEN:DK AUT:AT IRN:IR ECU:EC EGY:EG AUS:AU CAN:CA ALG:DZ CIV:CI NGA:NG TUR:TR KOR:KR PAR:PY SWE:SE RUS:RU UKR:UA POL:PL HUN:HU WAL:GB COD:CD GRE:GR CMR:CM SCO:GB SRB:RS SVK:SK PAN:PA MLI:ML RSA:ZA VEN:VE CHI:CL MCO:MC".split())
def read(path):
    return json.loads(path.read_text(encoding="utf-8"))
def nonlatin(s):
    return any(unicodedata.category(c).startswith("L") and "LATIN" not in unicodedata.name(c,"") for c in s)
def key(s):
    return "".join(c for c in unicodedata.normalize("NFKD",s.casefold()) if c.isalnum() and not unicodedata.combining(c))
DISTRICT = re.compile(r"\b(?:arrondissement|district|borough|ward|quartier|quartiere|barrio|neighbou?rhood|city sector|subdistrict|sub-district|stadtteil|ortsteil|bezirk|distrito|comuna|delegaci[oó]n)\b|(?:-ku|-gu|-dong)\b",re.I)
FRENCH = re.compile(r"^(Paris|Marseille|Lyon)\s+\d{1,2}(?:\b|[a-z])",re.I)
NUM = re.compile(r"\d")
def summary_row(c):
    return {k:c[k] for k in ("id","city","country","region_id","region","population","club_exception")}
def distance(a,b):
    y1,x1,y2,x2=map(math.radians,[a["lat"],a["lon"],b["lat"],b["lon"]])
    v=math.sin((y2-y1)/2)**2+math.cos(y1)*math.cos(y2)*math.sin((x2-x1)/2)**2
    return 12742*math.asin(min(1,math.sqrt(v)))
def fetch(iso, ids, pinned):
    url="https://download.geonames.org/export/dump/"+iso+".zip"
    req=urllib.request.Request(url,headers={"User-Agent":"Football-Conductor-geographic-audit/1.0"})
    with urllib.request.urlopen(req,timeout=120) as response:
        payload=response.read()
    found={}
    with zipfile.ZipFile(io.BytesIO(payload)) as z:
        with z.open(iso+".txt") as src:
            digest=hashlib.sha256()
            for line in src:
                digest.update(line)
                f=line.decode("utf-8").rstrip("\r\n").split("\t")
                if len(f)<19 or f[0] not in ids: continue
                found[int(f[0])]={"source_name":f[1],"ascii_name":f[2],"feature_class":f[6],"feature_code":f[7],"admin_codes":f[10:14],"lat":float(f[4]),"lon":float(f[5]),"source_population":int(f[14] or 0),"modified":f[18]}
    sha=digest.hexdigest()
    return iso,found,{"sha256":sha,"matches_pinned":sha==pinned if pinned else None,"matched":len(found),"expected":len(ids),"url":url}

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--source",action="store_true")
    parser.add_argument("--output",required=True)
    args=parser.parse_args()
    manifest=read(ROOT/"manifest.json")
    cities=[c for p in sorted((ROOT/"countries").glob("*.json")) for c in read(p)["cities"]]
    club_links=collections.defaultdict(list)
    for c in read(ROOT/"clubs.json"):club_links[c["geonames_id"]].append(f'{c["countryId"]}-{c["clubId"]}')
    assert len(cities)==manifest["total_cities"]==len(set(c["id"] for c in cities))
    names=collections.defaultdict(list)
    for c in cities:names[(c["country"],key(c["city"]))].append(c)
    collisions={k:v for k,v in names.items() if len(v)>1}
    source_names=collections.defaultdict(list)
    metadata={}; sources={}; errors={}
    if args.source:
        ids=collections.defaultdict(set)
        for c in cities:ids[ISO[c["country"]]].add(str(c["id"]))
        with concurrent.futures.ThreadPoolExecutor(max_workers=5) as pool:
            futures={pool.submit(fetch,iso,v,manifest["source_sha256"].get(iso)):iso for iso,v in ids.items()}
            for future in concurrent.futures.as_completed(futures):
                iso=futures[future]
                try:
                    _,found,info=future.result()
                    metadata.update(found);sources[iso]=info
                except Exception as e:errors[iso]=str(e)
        for c in cities:
            m=metadata.get(c["id"])
            if m:source_names[(c["country"],key(m["source_name"]))].append(c)
    rows=[]; per=collections.defaultdict(collections.Counter)
    for c in cities:
        flags=[]; name=c["city"]; m=metadata.get(c["id"])
        if nonlatin(name):flags.append("non_latin")
        if name!=unicodedata.normalize("NFC",name) or name.strip()!=name:flags.append("normalization")
        if NUM.search(name):flags.append("number_in_name")
        if DISTRICT.search(name):flags.append("district_name")
        if c["country"]=="FRA" and FRENCH.search(name):flags.append("confirmed_french_arrondissement")
        if len(collisions.get((c["country"],key(name)),[]))>1:flags.append("same_country_name")
        if m:
            if len(source_names[(c["country"],key(m["source_name"]))])>1:flags.append("same_source_name")
            if m["feature_class"]!="P" or m["feature_code"] in {"PPLX","PPLH","PPLQ","PPLW","PPLS"}:flags.append("source_type_review")
            if m["feature_code"] in {"PPLA3","PPLA4","PPLA5"}:flags.append("lower_admin_seat")
            if m["source_population"]!=c["population"]:flags.append("population_drift")
            if c["country"]=="FRA" and FRENCH.search(m["source_name"]) and "confirmed_french_arrondissement" not in flags:flags.append("confirmed_french_arrondissement")
            if DISTRICT.search(m["source_name"]) and "district_name" not in flags:flags.append("district_name")
        elif args.source:flags.append("missing_source")
        item={**summary_row(c),"flags":flags,"club_ids":club_links[c["id"]]}
        if m:item["source"]=m
        rows.append(item)
        per[c["country"]]["total"]+=1
        for flag in flags:per[c["country"]][flag]+=1
    duplicate_groups=[]
    for (country,k), group in sorted(collisions.items()):
        members=[summary_row(c) for c in group]
        near=[]
        for i,a in enumerate(group):
            for b in group[i+1:]:
                if a["id"] in metadata and b["id"] in metadata:
                    dist=distance(metadata[a["id"]],metadata[b["id"]])
                    if dist<10:near.append({"ids":[a["id"],b["id"]],"km":round(dist,2)})
        duplicate_groups.append({"country":country,"name_key":k,"members":members,"near_pairs":near})
    flags=collections.Counter(f for r in rows for f in r["flags"])
    confirmed=[r for r in rows if "confirmed_french_arrondissement" in r["flags"]]
    result={"scope":{"cities":len(rows),"countries":len(per),"regions":manifest["total_regions"],"club_links":sum(map(len,club_links.values()))},"source_coverage":{"matched":len(metadata),"sources":sources,"errors":errors},"flag_counts":dict(flags),"per_country":{k:dict(v) for k,v in sorted(per.items())},"feature_counts":dict(collections.Counter(m["feature_code"] for m in metadata.values())),"duplicate_groups":duplicate_groups,"confirmed_french_arrondissements":confirmed,"records":rows}
    out=pathlib.Path(args.output);out.parent.mkdir(parents=True,exist_ok=True)
    out.write_text(json.dumps(result,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    print("SCOPE",json.dumps(result["scope"],ensure_ascii=False))
    print("FLAGS",json.dumps(result["flag_counts"],ensure_ascii=False))
    print("FEATURES",json.dumps(result["feature_counts"]))
    print("SOURCE",json.dumps({"matched":len(metadata),"dumps":len(sources),"pinned_matches":sum(x["matches_pinned"] is True for x in sources.values()),"errors":errors}))
    print("DUPLICATE_GROUPS",len(duplicate_groups),"NEAR_PAIRS",sum(len(g["near_pairs"]) for g in duplicate_groups))
    print("FRENCH_ARRONDISSEMENTS",json.dumps(collections.Counter(r["city"].split()[0] for r in confirmed),ensure_ascii=False),"CLUB_LINKS",sum(len(r["club_ids"]) for r in confirmed))
    for k,v in sorted(per.items()):print("COUNTRY",k,json.dumps(dict(v),ensure_ascii=False))
    for r in rows:
        if set(r["flags"]) & {"number_in_name","district_name","source_type_review","confirmed_french_arrondissement"}:
            print("REVIEW",json.dumps({"country":r["country"],"id":r["id"],"city":r["city"],"flags":r["flags"],"feature":r.get("source",{}).get("feature_code"),"clubs":r["club_ids"]},ensure_ascii=False))
    for g in duplicate_groups:print("DUPLICATE",json.dumps(g,ensure_ascii=False))
if __name__=="__main__":main()
