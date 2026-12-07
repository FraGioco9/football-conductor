"""Experimental reward calibration; fixed beta-derived within-status baseline, no wage anchors."""
import argparse,json,math,statistics
from pathlib import Path
from simulate import run,N
TARGET={1:299.99*180000,5:2.99*180000}
TRAIN=[20261206,20261207,20261208]
TEST=[20261209,20261210,20261211]
def evaluate(base,x,seeds):
    # Scale total rewards and tilt their distribution by baseline economic strength.
    raw=[w*math.exp(x[1] if i<4 else -x[1]) for i,w in enumerate(base)]
    factor=math.exp(x[0])*sum(n*w for n,w in zip(N,base))/sum(n*w for n,w in zip(N,raw))
    rewards=[w*factor for w in raw]
    runs=[run(s,120,30,rewards,1.,market=True) for s in seeds]
    annual=[a for r in runs for a in r["annual"]]
    cells={}
    for t in range(1,6):
        for age in range(16,20):
            groups=[[c["earnings"] for c in r["complete_careers"] if c["tier"]==t and c["age"]==age] for r in runs]
            values=[v for g in groups for v in g]
            cells[t,age]=dict(mean=statistics.mean(values) if values else None,counts=list(map(len,groups)),gate=all(len(g)>=30 for g in groups))
    errors=[math.log(cells[t,16]['mean']/v) if cells[t,16]['mean'] else -10 for t,v in TARGET.items()]
    loss=min(e*e for e in errors)+sum(4*max(0,e)**2+.1*min(0,e)**2 for e in errors)
    utilization=[v for a in annual for v in a["club_utilization"]]
    occupancy=statistics.mean(a["occupied"] for a in annual)/6400
    loss+=4*statistics.mean((1-v)**2 for v in utilization)+4*(1-occupancy)**2
    for t in range(1,6):
        ref=cells[t,16]["mean"]
        price={1:299.99,5:2.99}.get(t,ref/180000 if ref else None)
        previous=price
        for age in range(16,20):
            cell=cells[t,age]
            raw_price=price*cell["mean"]/ref if price is not None and ref and cell["mean"] is not None else None
            cell["raw_price"]=raw_price
            cell["provisional_price"]=round(min(299.99,previous,raw_price),2) if previous is not None and raw_price is not None else None
            previous=cell["provisional_price"]
    return dict(parameters=x,rewards_millions=rewards,total_rewards=sum(n*w for n,w in zip(N,rewards))*1e6,loss=loss,occupancy=occupancy,mean_club_utilization=statistics.mean(utilization),payroll=statistics.mean(a["payroll"] for a in annual),cells={f"{t}-{a}":v for (t,a),v in cells.items()})
def main():
    p=argparse.ArgumentParser()
    p.add_argument("--output",required=True)
    p.add_argument("--config",default="scripts/economy/config.json")
    a=p.parse_args()
    base=json.loads(Path(a.config).read_text())["rewards_millions"]
    history=[]
    def score(x):
        r=evaluate(base,x,TRAIN);history.append(r);print(json.dumps(r),flush=True);return r
    best=score([0.,0.])
    for step in (.5,.25,.125):
        for i in range(2):
            x=best["parameters"]
            for sign in (-1,1):
                v=x.copy();v[i]+=sign*step
                if not (-3<=v[0]<=3 and -.5<=v[1]<=.5):continue
                r=score(v)
                if r["loss"]<best["loss"]:best=r
    validation=evaluate(base,best["parameters"],TEST)
    out=Path(a.output);out.mkdir(parents=True,exist_ok=True)
    (out/"calibration.json").write_text(json.dumps(dict(model="R20",targets=TARGET,training_seeds=TRAIN,validation_seeds=TEST,history=history,best=best,validation=validation,calibration_approved=False),indent=2,allow_nan=False))
if __name__=="__main__":main()
