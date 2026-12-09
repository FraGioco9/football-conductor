"""Convert pinned staging evidence into a reviewed first-batch correction patch."""
import argparse, hashlib, json, pathlib, unicodedata, urllib.request
ROOT=pathlib.Path("data/players/birthplaces")
BATCH={"FRA","MEX","ESP","SUI","JPN","BRA","SVK","IRN","POR"}
# Confirmed misleading source entries must not become replacements.
REJECT={2978771:"Saint-Leu source is a neighborhood with mismatched population",2987271:"Pierrefitte-sur-Seine merged into Saint-Denis 2025",3004630:"Le Chesnay merged into Le Chesnay-Rocquencourt 2019",8858096:"León neighborhood, not an independent city"}
ALIASES={1852736:"Satsumasendai",2659307:"Oetwil am See",2737921:"Marco de Canaveses"}
SOURCES=[
"https://www.insee.fr/fr/statistiques/8643952?geo=COM-93066",
"https://www.insee.fr/fr/statistiques/8643952?geo=COM-78158",
"https://qa.geonames.org/qa/2026-12-06/chkPostalCodeCities1000_FR.html",
"https://app.seg.guanajuato.gob.mx/ceo/IU/Busquedas/PAG_General.aspx?ClaveCCT=11EV0483W&turno=1",
"https://www.wikidata.org/wiki/Q15720",
"https://mapcarta.com/17664292",
"https://mapcarta.com/17821520",
"https://www.wikidata.org/wiki/Q210796"]
def key(s):return "".join(c for c in unicodedata.normalize("NFKD",s.casefold()) if c.isalnum() and not unicodedata.combining(c))
def read(p):return json.loads(p.read_text(encoding="utf-8"))
def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("staged",type=pathlib.Path)
    parser.add_argument("output",type=pathlib.Path)
    args=parser.parse_args()
    staged=read(args.staged)
    url="https://geo.api.gouv.fr/communes?fields=nom,code,codeRegion,codeDepartement&format=json"
    req=urllib.request.Request(url,headers={"User-Agent":"Football-Conductor-geographic-audit/1.0"})
    with urllib.request.urlopen(req,timeout=90) as response:raw=response.read()
    communes=json.loads(raw)
    assert len(communes)>30000
    municipal={}
    for c in communes:municipal.setdefault((c["codeRegion"],key(c["nom"])),[]).append(c)
    patch={"schema_version":1,"status":"reviewed-first-batch","staging_run":48312130704,"staging_artifact":16291006008,"staging_sha256":hashlib.sha256(args.staged.read_bytes()).hexdigest(),"municipal_source":{"url":url,"sha256":hashlib.sha256(raw).hexdigest()},"reference_urls":SOURCES,"rejected_candidates":REJECT,"countries":[]}
    for r in staged["countries"]:
        code=r["country"]
        if code not in BATCH:continue
        old=read(ROOT/"countries"/(code+".json"))["cities"]
        removed={c["id"] for c in r["excluded"]}
        used={(c["region_id"],key(c["city"])) for c in old if c["id"] not in removed}
        picked=[]
        for c in r["shortlist"]:
            if c["id"] in REJECT or c["flags"]:continue
            c={**c,"city":ALIASES.get(c["id"],c["city"])}
            if code=="FRA":
                matches=municipal.get((c["region_id"].split("-")[1],key(c["city"])),[])
                matches=[m for m in matches if m["codeDepartement"]==c["admin_codes"][1]]
                if len(matches)!=1:continue
                c["city"]=matches[0]["nom"]
                c["official_commune_code"]=matches[0]["code"]
            k=(c["region_id"],key(c["city"]))
            if k in used:continue
            picked.append(c);used.add(k)
            if len(picked)==r["needed"]:break
        assert len(picked)==r["needed"],(code,len(picked),r["needed"])
        patch["countries"].append({"country":code,"original_count":r["original_count"],"excluded":r["excluded"],"added":picked,"shortfall":0,"source_url":r["source_url"],"source_sha256":r["source_sha256"],"matches_original":r["matches_original"]})
        print("APPROVED",code,len(picked),json.dumps([(c["id"],c["city"],c["population"],c.get("official_commune_code")) for c in picked],ensure_ascii=False))
    assert {r["country"] for r in patch["countries"]}==BATCH
    assert sum(len(r["excluded"]) for r in patch["countries"])==60
    args.output.write_text(json.dumps(patch,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    print("Reviewed replacement patch: 60 removals, 60 additions; French communes matched against official register")
if __name__=="__main__":main()
