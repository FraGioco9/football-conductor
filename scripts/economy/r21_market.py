"""Experimental market primitives; no tier or status eligibility restrictions."""
from dataclasses import dataclass

@dataclass(frozen=True)
class Contract:
    player:int
    club:int
    wage:int
    expiry:int

@dataclass(frozen=True)
class Offer:
    player:int
    club:int
    wage:int
    duration:int
    role:str

def commitments(contracts,season,budgets):
    used=dict.fromkeys(budgets,0)
    seen=set()
    for c in contracts:
        if c.expiry<season: continue
        if c.player in seen or c.club not in used or type(c.wage) is not int or c.wage<0:
            raise ValueError("invalid active contract")
        seen.add(c.player)
        used[c.club]+=c.wage
    return used

def settle_round(offers,contracts,season,budgets,vacancies,eligible_roles):
    """One simultaneous bid round; rejected bidders may rebid next round."""
    used=commitments(contracts,season,budgets)
    active=[c for c in contracts if c.expiry>=season]
    signed={c.player for c in active}
    slots=dict(vacancies)
    accepted=[]
    for o in sorted(offers,key=lambda o:(-o.wage,o.player,o.club,o.role,o.duration)):
        if type(o.wage) is not int or o.wage<=0 or o.duration not in (1,2,3):
            raise ValueError("invalid offer")
        if o.club not in budgets or o.role not in eligible_roles.get(o.player,()):
            continue
        key=(o.club,o.role)
        if o.player in signed or slots.get(key,0)<=0 or used[o.club]+o.wage>budgets[o.club] or sum(c.club==o.club for c in active+accepted)>=25:
            continue
        c=Contract(o.player,o.club,o.wage,season+o.duration-1)
        accepted.append(c)
        signed.add(o.player)
        used[o.club]+=o.wage
        slots[key]-=1
    return active+accepted,slots,accepted

def self_test():
    budgets={1:100,2:80}
    existing=[Contract(1,1,60,3)]
    offers=[Offer(2,1,50,2,"ST"),Offer(2,2,45,2,"ST"),Offer(3,1,40,1,"GK")]
    slots={(1,"ST"):1,(2,"ST"):1,(1,"GK"):1}
    contracts,remaining,new=settle_round(offers,existing,2,budgets,slots,{2:("ST",),3:("GK",)})
    assert len(new)==2 and commitments(contracts,2,budgets)=={1:100,2:45}
    assert len({c.player for c in contracts})==len(contracts)
    assert settle_round(list(reversed(offers)),existing,2,budgets,slots,{2:("ST",),3:("GK",)})==(contracts,remaining,new)

if __name__=="__main__":
    self_test()
