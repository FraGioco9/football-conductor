"""Stage reviewed exclusions and ranked replacement candidates. Never writes canonical files."""
import argparse, concurrent.futures, hashlib, io, json, pathlib, re, unicodedata, urllib.request, zipfile

ROOT=pathlib.Path("data/players/birthplaces")
ISO=dict(x.split(":") for x in "FRA:FR MEX:MX ESP:ES SUI:CH JPN:JP ENG:GB BRA:BR SVK:SK IRN:IR POR:PT SEN:SN COL:CO DEN:DK ARG:AR KOR:KR CIV:CI".split())
ELIGIBLE={"PPL","PPLA","PPLA2","PPLA3","PPLA4","PPLA5","PPLC"}
def read(p):return json.loads(p.read_text(encoding="utf-8"))
def normalize(s):return unicodedata.normalize("NFC",s.strip())
def key(s):return "".join(c for c in unicodedata.normalize("NFKD",s.casefold()) if c.isalnum() and not unicodedata.combining(c))
def latin(s):return all(not unicodedata.category(c).startswith("L") or "LATIN" in unicodedata.name(c,"") for c in s)
def fetch(code,rule,bank,regions,english,protected,pinned,banned_ids):
    current=bank["cities"]
    ids={c["id"] for c in current}
    excluded=[]
    for c in current:
        if c["id"] in rule.get("ids",[]) or (rule.get("pattern") and re.search(rule["pattern"],c["city"],re.I)) or (rule.get("region") and c["region_id"]==rule["region"] and c["id"]!=rule.get("parent")):
            assert c["id"] not in protected,("club protected",code,c)
            assert not c["club_exception"],("exception protected",code,c)
            excluded.append(c)
    assert set(rule.get("ids",[])) <= {c["id"] for c in excluded},code
    assert excluded,code
    if rule.get("parent"):assert rule["parent"] in ids-{c["id"] for c in excluded},code
    retained=[c for c in current if c not in excluded]
    existing_keys={(c["region_id"],key(c["city"])) for c in retained}
    banned_keys={key(c["city"]) for c in excluded}
    iso=ISO[code];url=f"https://download.geonames.org/export/dump/{iso}.zip"
    with urllib.request.urlopen(urllib.request.Request(url,headers={"User-Agent":"Football-Conductor-geographic-audit/1.0"}),timeout=120) as r:payload=r.read()
    candidates=[]; skipped={}
    with zipfile.ZipFile(io.BytesIO(payload)) as z:
        with z.open(iso+".txt") as src:
            digest=hashlib.sha256()
            for line in src:
                digest.update(line)
                f=line.decode("utf-8").rstrip("\r\n").split("\t")
                if len(f)<19 or f[6]!="P" or f[7] not in ELIGIBLE or f[8]!=iso or (code=="ENG" and f[10]!="ENG"):continue
                try:ident,pop=int(f[0]),int(f[14])
                except ValueError:continue
                if ident in ids or ident in banned_ids or pop<=0:continue
                name=normalize(f[1]);ascii_name=normalize(f[2])
                if not name:continue
                rid=english.get("GB.ENG."+f[11]) if code=="ENG" else code+"-"+f[10]
                if not rid or rid not in regions:
                    skipped["unmapped_region"]=skipped.get("unmapped_region",0)+1;continue
                if rule.get("region")==rid or (rule.get("pattern") and re.search(rule["pattern"],name,re.I)):continue
                if key(name) in banned_keys or (rid,key(name)) in existing_keys:continue
                # Additional plausible urban subdivisions and unreviewed same-name cases are visible, not promoted.
                flags=[]
                if re.search(r"\d|\b(?:district|borough|ward|arrondissement|quartier|distrito|delegaci[oó]n|kreis)\b|-ku\b|-gu\b|-dong\b",name,re.I):flags.append("review_name")
                if code=="MEX" and rid=="MEX-09":flags.append("mexico_city_boundary")
                if code=="JPN" and rid=="JPN-40":flags.append("tokyo_boundary")
                if code=="BRA" and rid=="BRA-07":flags.append("brasilia_boundary")
                if not latin(name):flags.append("romanization")
                candidates.append({"id":ident,"city":name,"ascii_name":ascii_name,"region_id":rid,"region":regions[rid],"country":code,"population":pop,"club_exception":False,"feature_code":f[7],"admin_codes":f[10:14],"lat":float(f[4]),"lon":float(f[5]),"flags":flags})
    candidates.sort(key=lambda c:(-c["population"],c["id"]))
    selected=[]; keys=set(existing_keys)
    for c in candidates:
        if c["flags"] or (c["region_id"],key(c["city"])) in keys:continue
        selected.append(c);keys.add((c["region_id"],key(c["city"])))
        if len(selected)==len(excluded):break
    return {"country":code,"source_url":url,"source_sha256":digest.hexdigest(),"matches_original":digest.hexdigest()==pinned,"original_count":len(current),"excluded":excluded,"protected_count":sum(c["id"] in protected for c in current),"needed":len(excluded),"suggested":selected,"shortlist":candidates[:max(30,len(excluded)*3)],"skipped":skipped,"shortfall":len(excluded)-len(selected)}
def main():
    p=argparse.ArgumentParser();p.add_argument("--output",required=True);p.add_argument("--rules",default="city-exclusion-review.json");a=p.parse_args()
    rules=read(ROOT/a.rules)["rules"]
    manifest=read(ROOT/"manifest.json")
    protected={c["geonames_id"] for c in read(ROOT/"clubs.json")}
    regions={r["id"]:r["name"] for r in read(ROOT/"regions.json")}
    english={d["admin2"]:d["region_id"] for d in read(ROOT/"english-regions.json")["districts"]}
    patch=ROOT/"city-corrections.json"
    banned_ids={c["id"] for r in read(patch)["countries"] for c in r["excluded"]} if patch.exists() else set()
    with concurrent.futures.ThreadPoolExecutor(max_workers=5) as pool:
        futures=[pool.submit(fetch,c,r,read(ROOT/"countries"/(c+".json")),regions,english,protected,manifest["source_sha256"].get(ISO[c]),banned_ids) for c,r in rules.items()]
        results=[f.result() for f in futures]
    report={"schema_version":1,"status":"staging-only; candidates require review","excluded":sum(r["needed"] for r in results),"suggested":sum(len(r["suggested"]) for r in results),"shortfall":sum(r["shortfall"] for r in results),"countries":results}
    out=pathlib.Path(a.output);out.parent.mkdir(parents=True,exist_ok=True);out.write_text(json.dumps(report,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    print("TOTAL",json.dumps({k:v for k,v in report.items() if k!="countries"}))
    for r in results:
        print("COUNTRY",r["country"],"removed",r["needed"],"suggested",len(r["suggested"]),"shortfall",r["shortfall"],"pinned",r["matches_original"])
        print("EXCLUSIONS",r["country"],json.dumps([(c["id"],c["city"]) for c in r["excluded"]],ensure_ascii=False))
        print("SUGGESTED",r["country"],json.dumps([(c["id"],c["city"],c["region_id"],c["population"]) for c in r["suggested"]],ensure_ascii=False))
        print("SHORTLIST_FLAGS",r["country"],json.dumps([(c["id"],c["city"],c["flags"]) for c in r["shortlist"] if c["flags"]],ensure_ascii=False))
if __name__=="__main__":main()
