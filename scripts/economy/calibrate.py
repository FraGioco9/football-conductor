"""Experimental simulation-based salary calibration; no external dependencies."""
import argparse, json, math, statistics
from pathlib import Path
from simulate import run, STATUS

TARGETS={1:299.99*200000*.9,5:2.99*200000*.9}
BOUNDS=[(.025,.25),(.12,.65),(1.,5.),(.25,.9),(.01,.20)]
def evaluate(x,seeds,rewards,cap):
    anchors=(*x[:3],x[2]*math.exp(14*x[4]))
    if not anchors[0]<anchors[1]<anchors[2]<anchors[3]:
        return dict(loss=1e9,valid=False)
    runs=[run(seed,120,30,rewards,cap,anchors,x[3]) for seed in seeds]
    annual=[a for r in runs for a in r["annual"]]
    cells={t:[[c["earnings"] for c in r["complete_careers"] if c["tier"]==t and c["age"]==17] for r in runs] for t in TARGETS}
    means={t:statistics.mean([v for s in cells[t] for v in s]) if any(cells[t]) else None for t in TARGETS}
    occupancy=statistics.mean(a["occupied"] for a in annual)/6400
    loss=sum(math.log(means[t]/v)**2 if means[t] and means[t]>0 else 100 for t,v in TARGETS.items())
    util=[v for a in annual for v in a['club_utilization']]
    utilization_loss=statistics.mean((1-v)**2 for v in util)
    loss+=4*(1-occupancy)**2+4*utilization_loss
    status_utilization=[statistics.mean(a['club_utilization'][k] for a in annual for k,j in enumerate(STATUS) if j==i) for i in range(7)]
    careers=[c for r in runs for c in r['complete_careers']]
    placement=[[statistics.mean(a['skill_status_counts'][i][j] for a in annual) for j in range(7)] for i in range(5)]
    exposure={t:[sum(c['status_seasons'][j] for c in careers if c['tier']==t) for j in range(7)] for t in range(1,6)}
    free={t:sum(c['free_seasons'] for c in careers if c['tier']==t) for t in range(1,6)}
    assert all(sum(c['status_seasons'])+c['free_seasons']==c['retirement']-c['activation'] for c in careers)
    assert all(sum(map(sum,a['skill_status_counts']))==a['occupied'] for a in annual)
    return dict(utilization_loss=utilization_loss,mean_club_utilization=statistics.mean(util),status_utilization=status_utilization,clubs_at_95_share=statistics.mean(v>=.95 for v in util),placement=placement,career_status_seasons=exposure,career_free_seasons=free,loss=loss,valid=True,anchors=anchors,elasticity=x[3],upper_log_slope=x[4],s99_reference=anchors[3]*1e6,s99_affordable_empty_roster_by_status=[max(0,min(anchors[3]*(w/rewards[0])**x[3],w*cap-24*anchors[0]*(anchors[1]/anchors[0])**(-1.4)*(w/rewards[0])**x[3]))*1e6 for w in rewards],means=means,counts={t:list(map(len,s)) for t,s in cells.items()},occupancy=occupancy,payroll=statistics.mean(a["payroll"] for a in annual),sample_gate=all(len(s)>=30 for ss in cells.values() for s in ss))
def main():
    p=argparse.ArgumentParser()
    p.add_argument("--config",default="scripts/economy/config.json")
    p.add_argument("--output",required=True)
    p.add_argument("--rounds",type=int,default=3)
    a=p.parse_args()
    if not 1<=a.rounds<=6:p.error("rounds must be 1..6")
    cfg=json.loads(Path(a.config).read_text())
    rewards,cap=cfg["rewards_millions"],1.0
    train=[20261206,20261207,20261208]
    holdout=[20261209,20261210,20261211]
    x=[.06995123,.25555099,2.60283416,.5205668314,math.log(.25555099/.06995123)/10]
    history=[]
    assert set(train).isdisjoint(holdout)
    def score(v):
        result=evaluate(v,train,rewards,cap)
        history.append(dict(parameters=v.copy(),**result))
        print(json.dumps(history[-1]),flush=True)
        return result
    best=score(x)
    for k in range(a.rounds):
        for i,(lo,hi) in enumerate(BOUNDS):
            step=.22/(2**k)
            candidates=[]
            for sign in (-1,1):
                v=x.copy()
                v[i]=max(lo,min(hi,v[i]*math.exp(sign*step)))
                if v!=x:candidates.append((v,score(v)))
            for v,r in candidates:
                if r["loss"]<best["loss"]:x,best=v,r
    validation=evaluate(x,holdout,rewards,cap)
    out=Path(a.output);out.mkdir(parents=True,exist_ok=True)
    (out/"calibration.json").write_text(json.dumps(dict(training_seeds=train,validation_seeds=holdout,targets=TARGETS,salary_cap=cap,seasons_per_seed=120,utilization_target=1.0,bounds=BOUNDS,history=history,best=best,validation=validation,calibration_approved=False),indent=2,allow_nan=False))
if __name__=="__main__":main()
