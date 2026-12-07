"""Experimental annual lifecycle, with explicit retirement policy."""
from dataclasses import dataclass
from r21_world import Player,ROLES,QUOTAS
from r21_model import academy_tiers,sample_quality,BANDS
from r21_growth import grow

@dataclass(frozen=True)
class Candidate:
    player:Player
    origin:int
    tier:int

def academy(clubs,rng,next_id,bands=BANDS):
    candidates=[]
    for c in sorted(clubs,key=lambda c:c["id"]):
        roles=rng.sample(ROLES,5)
        for tier,role in zip(academy_tiers(rng,c["status"]),roles):
            age=16
            p=Player(next_id,-1,role,age,sample_quality(rng,tier,bands),
                     max(1,min(99,round(rng.gauss(47,21)))),rng.randint(26,29))
            candidates.append(Candidate(p,c["id"],tier))
            next_id+=1
    return candidates,next_id

def advance(players,contracts,season,rng,retirement,exposure):
    """Advance completed season; expired contracts become free agency."""
    active={c.player:c for c in contracts if c.expiry>=season}
    survivors=[];retired=[];remaining=[];earnings={}
    for p in players:
        c=active.get(p.id)
        earnings[p.id]=c.wage if c else 0
        if p.age>=39 or rng.random()<retirement.get(p.age,0):
            retired.append(p.id)
            continue
        training,sporting=exposure.get(p.id,(0,0))
        s=grow(p.suitability,p.age,p.aptitude,p.onset,training,sporting)
        retained=c if c and c.expiry>season else None
        survivors.append(Player(p.id,retained.club if retained else -1,p.role,p.age+1,s,p.aptitude,p.onset))
        if retained: remaining.append(retained)
    return survivors,remaining,retired,earnings

def self_test():
    import random
    from r21_world import opening_world
    from r21_market import Contract
    rng=random.Random(21)
    clubs,players=opening_world(21)
    assert QUOTAS[0]==3 and sum(QUOTAS[1:6])==8 and sum(QUOTAS[6:11])==8 and sum(QUOTAS[11:])==6
    candidates,next_id=academy(clubs,rng,6401)
    assert len(candidates)==1280 and next_id==7681
    assert all(c.player.age==16 for c in candidates)
    assert len({c.player.id for c in candidates})==1280
    p=Player(1,0,"GK",20,60,47,28)
    survivors,remaining,retired,earnings=advance([p],[Contract(1,0,100,1)],1,rng,{}, {})
    assert survivors[0].club==-1 and not remaining and not retired and earnings=={1:100}
    assert survivors[0].suitability>=p.suitability

if __name__=="__main__":
    self_test()
