"""Experimental multi-season runner. Never treats unfinished careers as complete."""
import random
from collections import defaultdict
from r21_world import opening_world
from r21_model import BANDS
from r21_season import season_step

def simulate(seed,seasons,policy,burn=0,followup=24):
    if not 0<=burn<seasons: raise ValueError("invalid observation window")
    rng=random.Random(seed)
    clubs,players=opening_world(seed,policy.get('bands',BANDS))
    contracts=[];history=[];next_id=6401
    cohorts={};earnings=defaultdict(int);completed=set();metrics=[]
    for year in range(1,seasons+followup+1):
        out=season_step(clubs,players,contracts,year,rng,next_id,history,policy)
        for i,t,a,signed in out["candidates"]:
            if burn<year<=seasons:
                cohorts[i]=(t,a)
                if not signed: completed.add(i)
        for i,value in out["earnings"].items():
            if i in cohorts: earnings[i]+=value
        completed.update(i for i in out["retired"] if i in cohorts)
        if burn<year<=seasons: metrics.append(out["metrics"])
        clubs,players,contracts,next_id,history=(out[k] for k in ("clubs","players","contracts","next_id","history"))
    report={}
    for t in range(1,7):
        for a in (16,):
            ids=[i for i,v in cohorts.items() if v==(t,a)]
            done=[i for i in ids if i in completed]
            report[t,a]=dict(candidates=len(ids),completed=len(done),censored=len(ids)-len(done),
                mean_completed=sum(earnings[i] for i in done)/len(done) if done else None)
    return report,metrics

def self_test():
    policy=dict(budgets={"D1":10000000,"D2":5000000,"Sovereign":1000000,"Federation":500000},
        weights={k:[1]*n for k,n in (("D1",16),("D2",16),("Sovereign",24),("Federation",24))},
        coefficient=lambda t,i:{c:16-r for row in t.values() for r,c in enumerate(row)},
        window=5,roles=lambda ps:{p.id:(p.role,) for p in ps},retirement={})
    report,metrics=simulate(21,2,policy,followup=0)
    assert sum(v["candidates"] for v in report.values())==2560
    assert len(report)==6 and len(metrics)==2
    assert all(v["completed"]+v["censored"]==v["candidates"] for v in report.values())
if __name__=="__main__":
    self_test()
