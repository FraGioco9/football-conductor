"""Diagnostic report, not a certification. Balanced samples are not world weights."""
import json
import sys
import statistics
from collections import defaultdict
from r21_progression_gate import validate_trajectory
from r21_model import expected_candidates

def report(pop, result):
    if result["mode"] != "isolated-test-only" or pop["seed"] != result["seed"]:
        raise ValueError("experiment mismatch")
    inputs = {p["id"]: p for p in pop["players"]}
    if len(inputs)!=len(pop["players"]) or len(result["players"])!=len(inputs):
        raise ValueError("population mismatch")
    groups=defaultdict(list)
    initial_counts={str(t):sum(max(p["attributes"].values())>=t for p in inputs.values()) for t in (90,95,99)}
    bands=pop["bands"]
    outside=sum(not bands[p["tier"]-1][0]<=p["initialBestSuitability"]<=bands[p["tier"]-1][1] for p in inputs.values())
    if pop.get('populationSource')!='synthetic-native-generator-only' or outside:
        raise ValueError('synthetic population or tier membership violation')
    weighted_groups=defaultdict(list)
    seen=set()
    for p in result["players"]:
        i=p["id"]
        if i in seen: raise ValueError("duplicate trajectory")
        seen.add(i)
        src=inputs[i]
        rows=p["rows"]
        if len(rows)!=src["endAge"]-src["age"]+2 or rows[0]["attributes"]!=src["attributes"]:
            raise ValueError("incomplete trajectory")
        validate_trajectory([r["attributes"] for r in rows],list(src["attributes"]))
        peak=max(r["suitability"] for r in rows)
        attr=max(max(r["attributes"].values()) for r in rows)
        weighted_groups[(src['tier'],src['age'],src['primary'])].append((rows[-1]['suitability']-rows[0]['suitability'],peak,attr,max(src['attributes'].values())))
        groups[(src["tier"],src["age"],src["trainingEligible"])].append((rows[-1]["suitability"]-rows[0]["suitability"],peak,attr))
    def summarize(v):
        return dict(n=len(v),mean_gain=statistics.mean(x[0] for x in v),
                    mean_peak=statistics.mean(x[1] for x in v),
                    suitability_counts={str(t):sum(x[1]>=t for x in v) for t in (90,95,99)},
                    attribute_counts={str(t):sum(x[2]>=t for x in v) for t in (90,95,99)})
    role_weights=dict(zip(('GK','RB','CB','LB','RWB','LWB','DM','CM','AM','RM','LM','RW','LW','ST'),(9,7,15,7,3,3,9,10,7,5,5,5,5,10)))
    age_weights={16:.30,17:.35,18:.20,19:.15}
    tier_weights=expected_candidates()
    if len(weighted_groups)!=336: raise ValueError("missing strata")
    weighted=[]
    for (tier,age,role),v in weighted_groups.items():
        w=tier_weights[tier-1]/sum(tier_weights)*age_weights[age]*role_weights[role]/sum(role_weights.values())/len(v)
        weighted.extend((w,x) for x in v)
    assert abs(sum(w for w,x in weighted)-1)<1e-8
    weighted_report=dict(mean_gain=sum(w*x[0] for w,x in weighted),
        suitability_rates={str(t):sum(w for w,x in weighted if x[1]>=t) for t in (90,95,99)},
        attribute_rates={str(t):sum(w for w,x in weighted if x[2]>=t) for t in (90,95,99)},
        initial_attribute_rates={str(t):sum(w for w,x in weighted if x[3]>=t) for t in (90,95,99)})
    return dict(academy_candidate_weighted=weighted_report,mode="diagnostic-only",seed=pop["seed"],sportingXP=result["sportingXP"],
                cohorts=[dict(tier=k[0],age=k[1],training=k[2],**summarize(v)) for k,v in sorted(groups.items())],
                initial_attribute_counts=initial_counts, initial_outside_band=outside,
                balanced_sample=summarize([x for v in groups.values() for x in v]))
if __name__=="__main__":
    with open(sys.argv[1]) as f: pop=json.load(f)
    with open(sys.argv[2]) as f: result=json.load(f)
    print(json.dumps(report(pop,result),indent=2))
