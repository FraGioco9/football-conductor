"""Explicit experimental policy; not production reward rules."""
from r21_simulation import simulate
from r21_calibration import score
from r21_search import search
from r21_model import BANDS

def policy(budgets,bands):
    return dict(budgets=budgets,bands=bands,
        weights={k:list(range(n,0,-1)) for k,n in (("D1",16),("D2",16),("Sovereign",24),("Federation",24))},
        coefficient=lambda t,i:{c:16-r for row in t.values() for r,c in enumerate(row)},
        window=5,roles=lambda ps:{p.id:(p.role,) for p in ps},
        retirement=dict(zip(range(33,40),(.02,.05,.12,.25,.45,.70,.90))))

def evaluate(budgets,bands,seeds,seasons,burn):
    values=[]
    for seed in seeds:
        report,metrics=simulate(seed,seasons,policy(budgets,bands),burn=burn)
        values.append(score(report,metrics)["loss"])
    return sum(values)/len(values)

def main():
    import argparse,json
    p=argparse.ArgumentParser()
    p.add_argument("--seasons",type=int,default=75)
    p.add_argument("--burn",type=int,default=15)
    p.add_argument("--steps",type=int,default=0)
    p.add_argument("--seeds",type=int,nargs="+",default=[21,22,23])
    a=p.parse_args()
    budgets=dict(D1=1000000000,D2=300000000,Sovereign=200000000,Federation=100000000)
    b,s,loss,n=search(budgets,BANDS,lambda b,s:evaluate(b,s,a.seeds,a.seasons,a.burn),a.steps)
    details=[]
    for seed in a.seeds:
        report,metrics=simulate(seed,a.seasons,policy(b,s),burn=a.burn)
        details.append(dict(seed=seed,cohorts=[dict(tier=t,age=age,**row) for (t,age),row in sorted(report.items())],metrics=score(report,metrics)))
    print(json.dumps(dict(budgets=b,bands=s,loss=loss,evaluations=n,seeds=a.seeds,seasons=a.seasons,burn=a.burn,details=details)))
if __name__=="__main__":
    main()
