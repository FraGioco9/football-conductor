"""Experimental role-aware roster demand and offer generation."""
from r21_world import ROLES,QUOTAS
from r21_market import Offer,commitments

def vacancies(clubs,assignments):
    slots={(c["id"],r):n for c in clubs for r,n in zip(ROLES,QUOTAS)}
    for club,role in assignments.values():
        key=(club,role)
        if slots.get(key,0)<=0: raise ValueError("invalid roster assignment")
        slots[key]-=1
    return slots

def bids(clubs,players,contracts,season,budgets,slots,eligible_roles,limit=3):
    """Propose alternatives per vacant role; settlement enforces actual budget."""
    used=commitments(contracts,season,budgets)
    signed={c.player for c in contracts if c.expiry>=season}
    pools={r:[] for r in ROLES}
    for p in players:
        if p.id not in signed:
            for r in eligible_roles.get(p.id,()):
                pools[r].append(p)
    for r in ROLES:
        pools[r].sort(key=lambda p:(-p.suitability,p.id))
    offers=[]
    for c in clubs:
        i=c["id"]
        residual=max(0,budgets[i]-used[i])
        missing=sum(slots.get((i,r),0) for r in ROLES)
        if not missing or not residual: continue
        share=residual/missing
        for r in ROLES:
            n=slots.get((i,r),0)
            if not n: continue
            for p in pools[r][:n+limit-1]:
                wage=min(residual,max(1,int(share*(p.suitability/70)**2)))
                offers.append(Offer(p.id,i,wage,1,r))
    return offers

def self_test():
    from r21_world import Player
    from r21_market import settle_round
    clubs=[{"id":0},{"id":1}]
    players=[Player(1,-1,"ST",18,80,47,28),Player(2,-1,"GK",20,65,47,28)]
    roles={1:("ST",),2:("GK",)}
    slots=vacancies(clubs,{})
    budgets={0:1000,1:500}
    offers=bids(clubs,players,[],1,budgets,slots,roles)
    contracts,_,new=settle_round(offers,[],1,budgets,slots,roles)
    assert len(new)==2
    assert all(v<=budgets[k] for k,v in commitments(contracts,1,budgets).items())
if __name__=="__main__":
    self_test()
