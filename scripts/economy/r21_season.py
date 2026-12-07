"""Experimental season integration; policy inputs are not canonical defaults."""
from collections import defaultdict
from r21_model import BANDS
from r21_competitions import domestic
from r21_international import qualify,international,mobility,update_status
from r21_rewards import rewards,coefficient_status
from r21_lifecycle import academy,advance
from r21_market_cycle import clear

def season_step(clubs,players,contracts,year,rng,next_id,history,policy):
    roster=defaultdict(list)
    for p in players:
        if p.club>=0: roster[p.club].append(p.suitability)
    ratings={c["id"]:sum(sorted(roster[c["id"]],reverse=True)[:11])/11
             + 40*max(0,11-len(roster[c["id"]]))/11 for c in clubs}
    tables=domestic(clubs,ratings,rng)
    a,b=qualify(tables)
    intl={"Sovereign":international(a,ratings,rng),"Federation":international(b,ratings,rng)}
    budgets=rewards(tables,intl,policy["budgets"],policy["weights"])
    points=policy["coefficient"](tables,intl)
    history=history+[points]
    _,statuses=coefficient_status(history,policy["window"])
    moved=mobility(clubs,tables,ratings,rng)
    moved=[dict(c,status=statuses[c["id"]]) for c in moved]
    candidates,next_id=academy(clubs,rng,next_id,policy.get('bands',BANDS))
    pool=players+[c.player for c in candidates]
    signed,assignments,metrics=clear(clubs,pool,contracts,year,budgets,policy["roles"](pool))
    employed={c.player:c.club for c in signed}
    for p in pool: p.club=employed.get(p.id,-1)
    activated=[p for p in pool if p.id in employed or p.id not in {c.player.id for c in candidates}]
    survivors,remaining,retired,earnings=advance(activated,signed,year,rng,policy["retirement"],
        {i:(1,1) for i in employed})
    return dict(clubs=moved,players=survivors,contracts=remaining,next_id=next_id,
        history=history,metrics=metrics,earnings=earnings,retired=retired,
        candidates=[(c.player.id,c.tier,c.player.age,c.player.id in employed) for c in candidates],
        budgets=budgets)

def self_test():
    import random
    from r21_world import opening_world
    clubs,players=opening_world(21)
    policy=dict(budgets={"D1":10000000,"D2":5000000,"Sovereign":1000000,"Federation":500000},
        weights={k:[1]*n for k,n in (("D1",16),("D2",16),("Sovereign",24),("Federation",24))},
        coefficient=lambda t,i:{c:16-r for row in t.values() for r,c in enumerate(row)},
        window=5,roles=lambda ps:{p.id:(p.role,) for p in ps},retirement={})
    out=season_step(clubs,players,[],1,random.Random(21),6401,[],policy)
    assert len(out["candidates"])==1280
    assert len(out["clubs"])==256
    assert sum(out["earnings"].values())<=sum(out["budgets"].values())
    assert 0<=out["metrics"]["occupancy"]<=1

if __name__=="__main__":
    self_test()
