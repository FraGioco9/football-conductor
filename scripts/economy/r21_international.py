"""Statistical postseason approximation, not official scheduling."""
from r21_competitions import match
from r21_model import global_status

def duel(rng,a,b,ratings,legs=2):
    points=[0,0]
    for leg in range(legs):
        x,y=match(rng,ratings[a if leg%2==0 else b],ratings[b if leg%2==0 else a])
        points[leg%2]+=x
        points[1-leg%2]+=y
    return a if points[0]>points[1] else b if points[1]>points[0] else rng.choice((a,b))

def international(ids,ratings,rng):
    if len(ids)!=24 or len(set(ids))!=24: raise ValueError("expected 24 clubs")
    order=list(ids)
    rng.shuffle(order)
    pts=dict.fromkeys(order,0)
    # Six distinct opponents, three home and three away.
    for j,a in enumerate(order):
        for offset in (1,2,3):
            b=order[(j+offset)%24]
            x,y=match(rng,ratings[a],ratings[b])
            pts[a]+=x
            pts[b]+=y
    tie={i:rng.random() for i in order}
    ranked=sorted(order,key=lambda i:(-pts[i],tie[i],i))
    eliminated=ranked[12:]
    q=ranked[:4]
    losers=[]
    for a,b in zip(ranked[4:8],reversed(ranked[8:12])):
        w=duel(rng,a,b,ratings)
        q.append(w);losers.append(b if w==a else a)
    eliminated=losers+eliminated
    while len(q)>1:
        winners=[];losers=[]
        for a,b in zip(q[:len(q)//2],reversed(q[len(q)//2:])):
            w=duel(rng,a,b,ratings,1 if len(q)==2 else 2)
            winners.append(w);losers.append(b if w==a else a)
        eliminated=losers+eliminated
        q=winners
    return q+eliminated

def qualify(tables):
    return ([i for n in range(8) for i in tables[n,1][:3]],
            [i for n in range(8) for i in tables[n,1][3:6]])

def mobility(clubs,tables,ratings,rng):
    divisions={c["id"]:c["division"] for c in clubs}
    for n in range(8):
        top,low=tables[n,1],tables[n,2]
        a=duel(rng,low[2],low[5],ratings)
        b=duel(rng,low[3],low[4],ratings)
        challenger=duel(rng,a,b,ratings)
        survivor=duel(rng,top[12],top[13],ratings)
        incumbent=top[13] if survivor==top[12] else top[12]
        for i in top[14:]: divisions[i]=2
        for i in low[:2]: divisions[i]=1
        if duel(rng,incumbent,challenger,ratings)==challenger:
            divisions[incumbent]=2
            divisions[challenger]=1
    return [dict(c,division=divisions[c["id"]]) for c in clubs]

def update_status(clubs,coefficient_order):
    statuses=global_status(coefficient_order)
    return [dict(c,status=statuses[c["id"]]) for c in clubs]

def self_test():
    import random
    from r21_world import opening_world
    from r21_competitions import domestic
    clubs,players=opening_world(21)
    ratings={c["id"]:sum(p.suitability for p in players if p.club==c["id"])/25 for c in clubs}
    rng=random.Random(21)
    tables=domestic(clubs,ratings,rng)
    a,b=qualify(tables)
    assert len(set(a+b))==48
    for ids in (a,b): assert set(international(ids,ratings,rng))==set(ids)
    moved=mobility(clubs,tables,ratings,rng)
    assert all(sum(c["nation"]==n and c["division"]==d for c in moved)==16 for n in range(8) for d in (1,2))
    assert len(update_status(moved,list(range(256))))==256

if __name__=="__main__":
    self_test()
