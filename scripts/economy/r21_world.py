"""Isolated synthetic opening world; no database or network dependencies."""
from dataclasses import dataclass
import random
from r21_growth import grow
from r21_model import global_status, BANDS

ROLES=("GK","RB","CB","LB","RWB","LWB","DM","CM","AM","RM","LM","RW","LW","ST")
QUOTAS=(3,2,2,2,1,1,2,3,1,1,1,1,1,4)

@dataclass
class Player:
    id:int
    club:int
    role:str
    age:int
    suitability:float
    aptitude:int
    onset:int

def opening_world(seed, bands=BANDS):
    rng=random.Random(seed)
    clubs=[dict(id=i,nation=i//32,division=1+(i%32)//16) for i in range(256)]
    # Experimental opening coefficient order, balanced across nations.
    order=sorted(range(256),key=lambda i:(i%32,rng.random()))
    statuses=global_status(order)
    players=[]
    for club in clubs:
        i=club["id"]
        club["status"]=statuses[i]
        lo,hi=bands[statuses[i]]
        for role,n in zip(ROLES,QUOTAS):
            for _ in range(n):
                age=rng.randint(16,39)
                aptitude=max(1,min(99,round(rng.gauss(47,21))))
                onset=rng.randint(26,29)
                s=rng.choices(range(lo,hi+1),weights=range(hi-lo+1,0,-1))[0]
                for a in range(16,age):
                    s=grow(s,a,aptitude,onset)
                players.append(Player(len(players)+1,i,role,age,s,aptitude,onset))
    return clubs,players

def self_test():
    clubs,players=opening_world(21)
    assert len(clubs)==256 and len(players)==6400
    assert len({p.id for p in players})==6400
    assert all(sum(p.club==c["id"] for p in players)==25 for c in clubs)
    assert all(1<=p.suitability<=99 for p in players)
    assert opening_world(21)==(clubs,players)
    assert opening_world(22)!=(clubs,players)

if __name__=="__main__":
    self_test()
