"""Experimental statistical competition layer; no official match engine."""
import math
import random
from collections import defaultdict
from r21_model import BETA

def strength(s):
    if not 1<=s<=99: raise ValueError("invalid strength")
    return math.exp(BETA*(s**3-50**3)/(55*12900))

def match(rng,home,away):
    h,a=1.2*strength(home),strength(away)
    d=.8*math.sqrt(h*a)
    x=rng.random()*(h+a+d)
    return (3,0) if x<h else (1,1) if x<h+d else (0,3)

def domestic(clubs,ratings,rng):
    leagues=defaultdict(list)
    for c in clubs: leagues[c["nation"],c["division"]].append(c["id"])
    if len(leagues)!=16 or any(len(v)!=16 for v in leagues.values()):
        raise ValueError("invalid league structure")
    tables={}
    for key,ids in sorted(leagues.items()):
        pts=dict.fromkeys(ids,0)
        for h in ids:
            for a in ids:
                if h==a: continue
                x,y=match(rng,ratings[h],ratings[a])
                pts[h]+=x
                pts[a]+=y
        tie={i:rng.random() for i in ids}
        tables[key]=sorted(ids,key=lambda i:(-pts[i],tie[i],i))
    return tables

def distribute(pool,ordered,weights):
    """Integer CC conservation; weights supplied by reward policy."""
    if type(pool) is not int or pool<0 or len(ordered)!=len(weights) or not ordered or len(set(ordered))!=len(ordered) or any(type(w) is not int or w<0 for w in weights) or not sum(weights):
        raise ValueError("invalid reward pool")
    total=sum(weights)
    amounts=[pool*w//total for w in weights]
    order=sorted(range(len(weights)),key=lambda i:(-(pool*weights[i]%total),i))
    for i in order[:pool-sum(amounts)]: amounts[i]+=1
    return dict(zip(ordered,amounts))

def self_test():
    from r21_world import opening_world
    clubs,players=opening_world(21)
    ratings={c["id"]:sum(p.suitability for p in players if p.club==c["id"])/25 for c in clubs}
    tables=domestic(clubs,ratings,random.Random(21))
    assert len(tables)==16 and len({i for v in tables.values() for i in v})==256
    assert strength(80)>strength(60)
    assert sum(distribute(1001,list(range(16)),list(range(16,0,-1))).values())==1001
    assert tables==domestic(clubs,ratings,random.Random(21))
if __name__=="__main__":
    self_test()
