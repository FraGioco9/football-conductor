"""Experimental coordinate search; evaluator must use common seeds."""
from r21_calibration import validate_config

def neighbors(budgets,bands):
    for k in sorted(budgets):
        for factor in (.8,1.25):
            v=dict(budgets);v[k]=max(1,round(v[k]*factor))
            if v!=budgets: yield v,bands
    edges=[bands[-1][0]]+[hi+1 for lo,hi in reversed(bands)]
    for j in range(7):
        for delta in (-1,1):
            e=edges.copy();e[j]+=delta
            if e[0]<1 or e[-1]>100 or any(a>=b for a,b in zip(e,e[1:])): continue
            yield budgets,tuple(reversed([(a,b-1) for a,b in zip(e,e[1:])]))

def search(budgets,bands,evaluate,steps=5):
    validate_config(budgets,bands)
    cache={}
    def run(b,s):
        key=(tuple(sorted(b.items())),tuple(s))
        if key not in cache: cache[key]=evaluate(b,s)
        return cache[key]
    best=run(budgets,bands)
    for _ in range(steps):
        options=[(run(b,s),b,s) for b,s in neighbors(budgets,bands)]
        value,b,s=min(options,key=lambda x:x[0])
        if value>=best: break
        best,budgets,bands=value,b,s
    return budgets,bands,best,len(cache)

def self_test():
    from r21_model import BANDS
    from r21_rewards import KEYS
    b=dict.fromkeys(KEYS,100)
    for x,y in neighbors(b,BANDS): validate_config(x,y)
    result=search(b,BANDS,lambda x,y:sum((v-125)**2 for v in x.values()),steps=4)
    assert result[2]==0
if __name__=="__main__":
    self_test()
