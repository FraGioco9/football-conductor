import argparse, csv, json, statistics
from pathlib import Path

def aggregate(paths, minimum):
    runs=[json.loads(p.read_text()) for p in paths]
    if not runs or len({r["seed"] for r in runs})!=len(runs):
        raise ValueError("missing runs or duplicate seeds")
    if len({(r["seasons"],r["burn"],r["model"]) for r in runs})!=1:
        raise ValueError("incompatible runs")
    annual=[a for r in runs for a in r["annual"]]
    rows=[]
    for tier in range(1,6):
        for age in range(16,20):
            samples=[[c["earnings"] for c in r["complete_careers"] if c["tier"]==tier and c["age"]==age] for r in runs]
            values=[v for s in samples for v in s]
            mean=statistics.mean(values) if values else None
            eligible=len(runs)>=3 and all(len(s)>=minimum for s in samples) and runs[0]["seasons"]>=75
            rows.append(dict(tier=tier,age=age,n=len(values),min_per_seed=min(map(len,samples)),mean_earnings=mean,median_earnings=statistics.median(values) if values else None,sample_gate=eligible,illustrative_price_eur=None if not eligible else __import__("math").ceil(mean/200000/.9*100)/100,illustrative_price_cc=None if not eligible else __import__("math").ceil(mean/.9/1000)*1000))
    careers=[c for r in runs for c in r["complete_careers"]]
    diagnostics=dict(
        mean_full_rosters=statistics.mean(a["full_rosters"] for a in annual),
        mean_clubs_two_gk=statistics.mean(a["clubs_two_gk"] for a in annual),
        mean_role_vacancies=[statistics.mean(a["role_vacancies"][i] for a in annual) for i in range(14)],
        mean_active_skill_tail={str(t):statistics.mean(a["active_skill_tail"][str(t)] for a in annual) for t in (80,85,90,95,99)},
        complete_career_count=len(careers),
        career_peak_share={str(t):sum(c["peak_skill"]>=t for c in careers)/len(careers) if careers else None for t in (90,95,99)})
    return dict(diagnostics=diagnostics,seeds=[r["seed"] for r in runs],observed_seasons=len(annual),mean_payroll=statistics.mean(a["payroll"] for a in annual),mean_occupied=statistics.mean(a["occupied"] for a in annual),mean_moves=statistics.mean(a["moves"] for a in annual),calibration_approved=False,prices=rows)
def main():
    p=argparse.ArgumentParser()
    p.add_argument("--input",required=True)
    p.add_argument("--output",required=True)
    p.add_argument("--minimum",type=int,default=30)
    a=p.parse_args()
    if a.minimum<1: p.error("minimum must be positive")
    result=aggregate(sorted(Path(a.input).rglob("result.json")),a.minimum)
    out=Path(a.output); out.mkdir(parents=True,exist_ok=True)
    (out/"summary.json").write_text(json.dumps(result,indent=2,allow_nan=False))
    with (out/"prices.csv").open("w",newline="") as f:
        w=csv.DictWriter(f,fieldnames=list(result["prices"][0])); w.writeheader(); w.writerows(result["prices"])
if __name__=="__main__": main()
