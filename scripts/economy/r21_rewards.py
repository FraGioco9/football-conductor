"""Experimental policy adapter; weights and coefficient rules are explicit inputs."""
from collections import defaultdict
from r21_competitions import distribute
from r21_model import global_status

KEYS=("D1","D2","Sovereign","Federation")

def rewards(tables,international,budgets,weights):
    if set(budgets)!=set(KEYS) or set(weights)!=set(KEYS):
        raise ValueError("four independent competition policies required")
    if set(tables)!={(n,d) for n in range(8) for d in (1,2)}:
        raise ValueError("invalid domestic tables")
    result=defaultdict(int)
    for d,key in enumerate(KEYS[:2],1):
        pool=budgets[key]
        if type(pool) is not int or pool<0: raise ValueError("invalid budget")
        for n in range(8):
            for i,v in distribute(pool//8+int(n<pool%8),tables[n,d],weights[key]).items():
                result[i]+=v
    for key in KEYS[2:]:
        for i,v in distribute(budgets[key],international[key],weights[key]).items():
            result[i]+=v
    assert sum(result.values())==sum(budgets.values())
    return dict(result)

def coefficient_status(history,window):
    """History contains externally supplied canonical season points by club."""
    if type(window) is not int or window<1 or not history: raise ValueError("invalid history")
    ids=set(history[-1])
    if len(ids)!=256 or any(set(row)!=ids for row in history): raise ValueError("invalid club history")
    totals={i:sum(row[i] for row in history[-window:]) for i in ids}
    order=sorted(ids,key=lambda i:(-totals[i],-history[-1][i],i))
    return totals,global_status(order)

def self_test():
    tables={(n,d):list(range(n*32+(d-1)*16,n*32+d*16)) for n in range(8) for d in (1,2)}
    international={"Sovereign":list(range(24)),"Federation":list(range(24,48))}
    budgets=dict(zip(KEYS,(1001,202,303,404)))
    weights={k:list(range(16 if k in KEYS[:2] else 24,0,-1)) for k in KEYS}
    assert sum(rewards(tables,international,budgets,weights).values())==1910
    history=[dict.fromkeys(range(256),0),{i:i for i in range(256)}]
    totals,status=coefficient_status(history,2)
    assert status[255]==0 and status[0]==5

if __name__=="__main__":
    self_test()
