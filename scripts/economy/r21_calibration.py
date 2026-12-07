"""Experimental calibration scoring; incomplete cohorts cannot certify a candidate."""
import math
from r21_model import TARGETS,validate_bands
from r21_rewards import KEYS

def validate_config(budgets,bands):
    validate_bands(bands)
    if set(budgets)!=set(KEYS) or any(type(v) is not int or v<=0 for v in budgets.values()):
        raise ValueError("invalid budgets")

def score(report,metrics):
    errors=[]
    for tier,target in enumerate(TARGETS,1):
        row=report[tier,16]
        if not row["candidates"] or row["censored"] or row["completed"]!=row["candidates"]:
            raise ValueError("complete observation required")
        value=row["mean_completed"]
        if value is None or not math.isfinite(value) or value<0: raise ValueError("invalid earnings")
        error=(value-target)/target
        errors.append(error**2*(2 if error>0 else 1))
    if not metrics: raise ValueError("missing metrics")
    occupancy=sum(m["occupancy"] for m in metrics)/len(metrics)
    payroll=sum(m["payroll_ratio"] for m in metrics)/len(metrics)
    return dict(loss=sum(errors)/6+10*max(0,.99-occupancy)**2+10*max(0,.99-payroll)**2,
                occupancy=occupancy,payroll=payroll)

def self_test():
    from r21_model import BANDS
    validate_config(dict.fromkeys(KEYS,100),BANDS)
    report={(t,16):dict(candidates=1,completed=1,censored=0,mean_completed=v) for t,v in enumerate(TARGETS,1)}
    assert score(report,[dict(occupancy=1,payroll_ratio=1)])["loss"]==0
    report[1,16]["censored"]=1
    try: score(report,[dict(occupancy=1,payroll_ratio=1)])
    except ValueError: pass
    else: raise AssertionError("censored cohort accepted")
if __name__=="__main__":
    self_test()
