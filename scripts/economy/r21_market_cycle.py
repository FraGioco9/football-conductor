"""Experimental market clearing, independent of production."""
from r21_market import commitments,settle_round
from r21_roster import group_roles,flexible_slots,bids,TARGETS

def clear(clubs,players,contracts,season,budgets,natural_roles,max_rounds=30):
    eligible={p.id:group_roles(natural_roles.get(p.id,(p.role,))) for p in players}
    active=[c for c in contracts if c.expiry>=season]
    if any(v>budgets[k] for k,v in commitments(active,season,budgets).items()):
        raise ValueError("inherited commitments exceed budget; funding policy required")
    assignments={c.player:(c.club,eligible[c.player][0]) for c in active}
    for _ in range(max_rounds):
        slots=flexible_slots(clubs,assignments)
        offers=bids(clubs,players,active,season,budgets,slots,eligible)
        active,_,new=settle_round(offers,active,season,budgets,slots,eligible)
        if not new: break
        for c in new:
            choices=eligible[c.player]
            g=max(choices,key=lambda g:TARGETS[g]-sum(v==(c.club,g) for v in assignments.values()))
            assignments[c.player]=(c.club,g)
    used=commitments(active,season,budgets)
    assert all(v<=budgets[k] for k,v in used.items())
    return active,assignments,{"occupancy":len(active)/(25*len(clubs)),
        "payroll_ratio":sum(used.values())/max(1,sum(budgets.values())),
        "free_agents":len(players)-len(active)}

def self_test():
    from r21_world import Player
    clubs=[{"id":0},{"id":1}]
    players=[Player(i,-1,"CB",20,60+i%20,47,28) for i in range(1,61)]
    budgets={0:10000,1:10000}
    contracts,assignments,metrics=clear(clubs,players,[],1,budgets,{})
    assert len(contracts)==len(assignments)
    assert all(sum(c.club==i for c in contracts)<=25 for i in budgets)
    assert metrics["occupancy"]>0
    assert 0<=metrics["payroll_ratio"]<=1

if __name__=="__main__":
    self_test()
