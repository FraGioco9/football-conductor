"""Complete staged England and Senegal corrections; protect all club mappings."""
import argparse, json, pathlib, hashlib, unicodedata
ROOT=pathlib.Path("data/players/birthplaces")
# Candidate replacements in the same built-up place as a retained city, or ambiguous locality identity.
REJECT={"North Watford","Walkden","Wednesfield","Felling","Bentley","Lower Earley","Tyldesley","Hyde","Loughton","Prestwich","Stanley","Hoddesdon","Brighouse","Darwen","Totton","Christchurch","Billingham"}
# Conservative subset of independent, named towns from the population-ranked shortlist.
# Review is about distinct localities, not a claim that each is an independent local authority.
def key(s):return "".join(c for c in unicodedata.normalize("NFKD",s.casefold()) if c.isalnum() and not unicodedata.combining(c))
def read(p):return json.loads(p.read_text(encoding="utf-8"))
def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("staged",type=pathlib.Path)
    parser.add_argument("output",type=pathlib.Path)
    a=parser.parse_args()
    patch=read(a.output)
    staged=read(a.staged)
    assert hashlib.sha256(a.staged.read_bytes()).hexdigest()==patch["staging_sha256"]
    assert not any(c["country"] in {"ENG","SEN"} for c in patch["countries"])
    for r in staged["countries"]:
        code=r["country"]
        if code not in {"ENG","SEN"}:continue
        old=read(ROOT/"countries"/(code+".json"))["cities"]
        removed={c["id"] for c in r["excluded"]}
        used={(c["region_id"],key(c["city"])) for c in old if c["id"] not in removed}
        picked=[]
        for c in r["shortlist"]:
            if c["flags"] or (code=="ENG" and c["city"] in REJECT):continue
            k=(c["region_id"],key(c["city"]))
            if k in used:continue
            picked.append(c);used.add(k)
            if len(picked)==r["needed"]:break
        shortfall=r["needed"]-len(picked)
        assert shortfall==(1 if code=="SEN" else 0),(code,shortfall)
        patch["countries"].append({"country":code,"original_count":r["original_count"],"excluded":r["excluded"],"added":picked,"shortfall":shortfall,"source_url":r["source_url"],"source_sha256":r["source_sha256"],"matches_original":r["matches_original"]})
        print("APPROVED",code,len(picked),"SHORTFALL",shortfall,json.dumps([(c["id"],c["city"],c["population"]) for c in picked],ensure_ascii=False))
    patch["status"]="reviewed-first-and-second-batches"
    patch["england_rejected_candidate_names"]=sorted(REJECT)
    patch["senegal_shortfall_reason"]="No additional eligible positive-population source record in frozen source; never invent replacement"
    a.output.write_text(json.dumps(patch,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
if __name__=="__main__":main()
