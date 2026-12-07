"""R23 isolated direct-redemption experiment."""
import random,json
from collections import Counter,defaultdict
from fractions import Fraction
from r21_world import opening_world,ROLES,Player
from r21_model import PRICES,BANDS,sample_quality
from r21_growth import grow
from r21_lifecycle import academy,Candidate
from r21_competitions import domestic
from r21_international import qualify,international,mobility
from r21_rewards import coefficient_status,rewards,KEYS
from r22_optimize import policies
from r22_annual_market import GROUP,HAZARD,PRICE

TARGET=((12,13,0,0,0,0),(3,12,10,0,0,0),(0,3,12,10,0,0),(0,0,3,12,10,0),(0,0,0,3,12,10),(0,0,0,0,5,20))

def simulate(seed,seasons=75,burn=25,budget=1_000_000_000,split=(70,6.5,20,3.5),d1=None,d2=None,reserve_policy=False,rank_overrides=None,fixed_status=False,liquidity_priority=False,equal_market=False,unlimited=False):
    _,_,weights=next(policies(1))
    weights['D1']=[1950,1500,1200,1000,800,700,550,450,350,300,250,250,200,200,150,150]
    if d1 is not None: weights['D1']=d1
    if d2 is not None: weights['D2']=d2
    if rank_overrides is not None: weights.update(rank_overrides)
    assert sum(Fraction(str(x)) for x in split)==100 and all(sum(w)==10000 for w in weights.values())
    pools=dict(zip(KEYS,[int(budget*Fraction(str(x))//100) for x in split[:3]]+[0]))
    pools['Federation']=budget-sum(pools.values())
    rng=random.Random(seed)
    clubs,players=opening_world(seed)
    next_id=6401
    wallets=Counter()
    origins={}
    history=[]
    totals=Counter()
    generated=Counter()
    redeemed=Counter()
    stock=Counter()
    status_stock=Counter()
    status_counts=Counter()
    purchase_status=Counter()
    purchase_origin={}
    inherited=Counter()
    origin_stock=Counter()
    elite_t3_reasons=Counter()
    short_roster_reasons=Counter()
    anomalous=Counter()
    cumulative=0
    status_income=Counter()
    status_spend=Counter()
    status_wallet_years=Counter()
    forecast=Counter()
    for year in range(1,seasons+1):
        roster=defaultdict(list)
        survivors=[]
        for p in players:
            if p.age>=39 or rng.random()<HAZARD.get(p.age,0):
                origins.pop(p.id,None)
                purchase_origin.pop(p.id,None)
                continue
            p.suitability=grow(p.suitability,p.age,p.aptitude,p.onset)
            p.age+=1
            survivors.append(p)
            roster[p.club].append(p)
        players=survivors
        ratings={i:(sum(sorted((p.suitability for p in roster[i]),reverse=True)[:11])+40*max(0,11-len(roster[i])))/11 for i in range(256)}
        forecast.clear()
        for _ in range(8):
            ft=domestic(clubs,ratings,rng)
            a,b=qualify(ft)
            forecast.update(rewards(ft,{'Sovereign':international(a,ratings,rng),'Federation':international(b,ratings,rng)},pools,weights))
        candidates,next_id=([],next_id) if unlimited else academy(clubs,rng,next_id,BANDS)
        available={c.player.id:c for c in candidates}
        bought=[]
        if unlimited:
            # Independent on-demand redemption: no shared supply or priority.
            for i in range(256):
                ps=roster[i]
                while len(ps)<25:
                    tier=next((t for t in range(1,7) if PRICE[t-1]<=wallets[i]),None)
                    if tier is None: break
                    # Above minimum coverage, defer if one more season's
                    # forecast rewards could finance a better tier.
                    if len(ps)>=20 and tier>1 and wallets[i]+forecast[i]/8>=PRICE[tier-2]:
                        break
                    cost=PRICE[tier-1]
                    player=Player(next_id,i,rng.choice(ROLES),16,sample_quality(rng,tier,BANDS),max(1,min(99,round(rng.gauss(47,21)))),rng.randint(26,29))
                    next_id+=1
                    c=Candidate(player,i,tier)
                    candidates.append(c)
                    bought.append(c)
                    wallets[i]-=cost
                    cumulative+=cost
                    if year>burn:
                        status_spend[clubs[i]['status']]+=cost
                        purchase_status[clubs[i]['status'],tier]+=1
                        if clubs[i]['status']==0 and tier==3:
                            elite_t3_reasons['unlimited_market','under20' if len(ps)<20 else '20plus']+=1
                    ps.append(player)
                    players.append(player)
                    origins[player.id]=tier
                    purchase_origin[player.id]=clubs[i]['status']
                if year>burn and len(ps)<20:
                    short_roster_reasons[clubs[i]['status'],'liquidity']+=1
        elif equal_market:
            # Simultaneous requests; one candidate per club per round.
            while available:
                ranked=sorted(available.values(),key=lambda c:(c.tier,-c.player.suitability,c.player.id))
                requests=defaultdict(list)
                for i in range(256):
                    if len(roster[i])>=25: continue
                    c=next((a for a in ranked if PRICE[a.tier-1]<=wallets[i]),None)
                    if c is None: continue
                    # Optional saving: wait if next year's estimated income
                    # would make a better available tier affordable.
                    if len(roster[i])>=20 and any(a.tier<c.tier and PRICE[a.tier-1]<=wallets[i]+forecast[i]/8 for a in ranked):
                        continue
                    requests[c.player.id].append(i)
                if not requests: break
                for pid,claimants in sorted(requests.items()):
                    i=rng.choice(claimants)
                    c=available.pop(pid)
                    cost=PRICE[c.tier-1]
                    assert wallets[i]>=cost and len(roster[i])<25
                    if year>burn:
                        status_spend[clubs[i]['status']]+=cost
                        purchase_status[clubs[i]['status'],c.tier]+=1
                        if clubs[i]['status']==0 and c.tier==3:
                            elite_t3_reasons['equal_market','under20' if len(roster[i])<20 else '20plus']+=1
                    wallets[i]-=cost
                    cumulative+=cost
                    c.player.club=i
                    roster[i].append(c.player)
                    players.append(c.player)
                    origins[pid]=c.tier
                    purchase_origin[pid]=clubs[i]['status']
                    bought.append(c)
            if year>burn:
                for i in range(256):
                    if len(roster[i])<20:
                        short_roster_reasons[clubs[i]['status'],'academy_empty' if not available else 'liquidity']+=1
        else:
            # Estimated sustainable replacement cost: annual revenue divided
            # by expected annual turnover. No status/tier eligibility restrictions.
            order=list(range(256))
            rng.shuffle(order)
            order.sort(key=lambda i: (0,len(roster[i]),-wallets[i]) if len(roster[i])<20 else (1,-wallets[i],len(roster[i]))) if liquidity_priority else order.sort(key=lambda i:len(roster[i]))
            for i in order:
                ps=roster[i]
                expected=forecast[i]/8
                turnover=max(1,len(ps)/20)
                target=max(expected/turnover, wallets[i]/max(1,25-len(ps)))
                if fixed_status: target=max(target,wallets[i])
                stop_reason='academy_empty'
                while len(ps)<25 and available:
                    counts=Counter(GROUP[p.role] for p in ps)
                    minimum=(2,6,6,4)
                    deficits=[g for g in range(4) if counts[g]<minimum[g]]
                    options=[c for c in available.values() if not deficits or GROUP[c.player.role] in deficits]
                    if not options:
                        stop_reason='role_availability'
                        break
                    # Preserve savings for the best sustainable tier. Below 20,
                    # prioritize coverage and use affordable alternatives.
                    sustainable=[c for c in options if PRICE[c.tier-1]<=max(target,PRICE[-1])]
                    if not sustainable:
                        stop_reason='sustainable_tier_unavailable'
                        break
                    desired=min(c.tier for c in sustainable)
                    if len(ps)>=20:
                        # Wait for the intended quality rather than fill a permanent slot.
                        desired=min(t for t in range(1,7) if PRICE[t-1]<=max(target,PRICE[-1]))
                        options=[c for c in sustainable if c.tier<=desired and PRICE[c.tier-1]<=wallets[i]]
                    else:
                        options=[c for c in sustainable if PRICE[c.tier-1]<=wallets[i]]
                    if not options:
                        stop_reason='liquidity_or_wait_policy' if any(PRICE[c.tier-1]>wallets[i] for c in sustainable) else 'desired_tier_unavailable'
                        break
                    if reserve_policy:
                        # Reserve enough for expected next-season exits plus one
                        # contingency, net of guaranteed domestic minimum reward.
                        import math
                        exits=sum(1 if p.age>=39 else HAZARD.get(p.age,0) for p in ps)
                        guaranteed=min(pools[k]//8*weights[k][-1]//10000 for k in ('D1','D2'))
                        if len(ps)>=20:
                            reserve=max(0,(max(0,20-(len(ps)+1-math.ceil(exits)-1)))*PRICE[-1]-guaranteed)
                            # Prefer the tier sustainable from revenue per expected exit,
                            # or one tier better when savings can cover it.
                            annual_target=expected/max(1,exits)
                            desired_tier=min(t for t in range(1,7) if PRICE[t-1]<=max(annual_target,PRICE[-1]))
                            aspirational=max(1,desired_tier-1)
                            options=[a for a in options if PRICE[a.tier-1]<=wallets[i]-reserve and (len(ps)<23 or a.tier<=aspirational)]
                            if not options:
                                stop_reason='preventive_reserve_or_wait'
                                break
                        else:
                            # Keep funds for every remaining minimum-roster slot.
                            reserve=max(0,19-len(ps))*PRICE[-1]
                            safe=[a for a in options if PRICE[a.tier-1]<=wallets[i]-reserve]
                            options=safe or [a for a in options if PRICE[a.tier-1]==min(PRICE[b.tier-1] for b in options)]
                    c=max(options,key=lambda c:(c.player.suitability,-c.player.id))
                    if year>burn and clubs[i]['status']==0 and c.tier==3:
                        higher=[a for a in available.values() if a.tier<3]
                        compatible=[a for a in higher if not deficits or GROUP[a.player.role] in deficits]
                        affordable=[a for a in compatible if PRICE[a.tier-1]<=wallets[i]]
                        reason=('academy_empty' if not higher else 'role_availability' if not compatible else 'liquidity' if not affordable else 'sustainable_target' if not any(PRICE[a.tier-1]<=max(target,PRICE[-1]) for a in affordable) else 'quality_selection')
                        elite_t3_reasons[reason,'under20' if len(ps)<20 else '20plus']+=1
                    cost=PRICE[c.tier-1]
                    wallets[i]-=cost
                    cumulative+=cost
                    if year>burn: status_spend[clubs[i]['status']]+=cost
                    c.player.club=i
                    ps.append(c.player)
                    players.append(c.player)
                    origins[c.player.id]=c.tier
                    bought.append(c)
                    purchase_origin[c.player.id]=clubs[i]['status']
                    if year>burn: purchase_status[clubs[i]['status'],c.tier]+=1
                    del available[c.player.id]
                if year>burn and len(ps)<20:
                    short_roster_reasons[clubs[i]['status'],stop_reason]+=1
        ratings={i:(sum(sorted((p.suitability for p in roster[i]),reverse=True)[:11])+40*max(0,11-len(roster[i])))/11 for i in range(256)}
        tables=domestic(clubs,ratings,rng)
        a,b=qualify(tables)
        intl={'Sovereign':international(a,ratings,rng),'Federation':international(b,ratings,rng)}
        income=rewards(tables,intl,pools,weights)
        wallets.update(income)
        if year>burn:
            for c in clubs:
                status_income[c['status']]+=income[c['id']]
                status_wallet_years[c['status']]+=wallets[c['id']]
        points={c:(32 if d==1 else 16)-rank for (_,d),row in tables.items() for rank,c in enumerate(row)}
        for row in intl.values():
            for rank,c in enumerate(row): points[c]+=24-rank
        history.append(points)
        _,statuses=coefficient_status(history,5)
        clubs=[dict(c,status=c['status'] if fixed_status else statuses[c['id']]) for c in mobility(clubs,tables,ratings,rng)]
        assert min(wallets.values())>=0
        assert sum(wallets.values())+cumulative==year*budget
        assert len({p.id for p in players})==len(players)
        assert all(len(ps)<=25 for ps in roster.values())
        if year>burn:
            totals.update(players=len(players),covered=sum(min(20,len(roster[i])) for i in range(256)),under20=sum(len(roster[i])<20 for i in range(256)),spent=sum(PRICE[c.tier-1] for c in bought),unredeemed=len(available))
            generated.update(c.tier for c in candidates)
            redeemed.update(c.tier for c in bought)
            stock.update(origins.get(p.id,0) for p in players)
            for c in clubs:
                st=c['status']
                status_counts[st]+=1
                status_stock.update((st,origins.get(p.id,0)) for p in roster[c['id']])
                for p in roster[c['id']]:
                    t=origins.get(p.id,0)
                    if t:
                        origin_stock[st,t,purchase_origin[p.id]]+=1
                    if t and not TARGET[st][t-1]:
                        anomalous[st,t]+=1
                        if purchase_origin.get(p.id)!=st: inherited[st,t]+=1
    n=seasons-burn
    assert all(sum(origin_stock[s,t,o] for o in range(6))==status_stock[s,t] for s in range(6) for t in range(1,7))
    assert sum(short_roster_reasons.values())==totals['under20']
    assert sum(elite_t3_reasons.values())==purchase_status[0,3]
    final_wallets=Counter()
    final_counts=Counter()
    for c in clubs:
        final_wallets[c['status']]+=wallets[c['id']]
        final_counts[c['status']]+=1
    assert sum(final_wallets.values())==sum(wallets.values())
    assert sum(status_income.values())==n*budget
    assert sum(status_spend.values())==totals['spent']
    return dict(supply_mode='unlimited_on_demand' if unlimited else 'finite',status_finance=[dict(status=s,clubs=final_counts[s],annual_income=status_income[s]/n,annual_spend=status_spend[s]/n,annual_net=(status_income[s]-status_spend[s])/n,mean_year_end_wallet=status_wallet_years[s]/n/final_counts[s],final_wallet=final_wallets[s],final_wallet_per_club=final_wallets[s]/final_counts[s]) for s in range(6)],elite_t3_reasons=[dict(reason=k[0],roster=k[1],annual_count=v/n) for k,v in sorted(elite_t3_reasons.items())],short_roster_reasons=[dict(status=k[0],reason=k[1],annual_count=v/n) for k,v in sorted(short_roster_reasons.items())],origin_stock=[[[origin_stock[s,t,o]/n for o in range(6)] for t in range(1,7)] for s in range(6)],seed=seed,seasons=seasons,burn=burn,rewards=budget,split=[float(x) for x in split],pools=pools,weights=weights,mean_roster=totals['players']/256/n,coverage=totals['covered']/5120/n,under20=totals['under20']/n,spent=totals['spent']/n,unredeemed=totals['unredeemed']/n,wallets=sum(wallets.values()),tiers=[dict(tier=t,generated=generated[t]/n,redeemed=redeemed[t]/n,stock=stock[t]/n) for t in range(1,7)],purchase_matrix=[[purchase_status[s,t]/n for t in range(1,7)] for s in range(6)],anomalous_stock=[[anomalous[s,t]/n for t in range(1,7)] for s in range(6)],inherited_anomalous_stock=[[inherited[s,t]/n for t in range(1,7)] for s in range(6)],status_rosters=[dict(status=s,tiers=[status_stock[s,t]/status_counts[s] for t in range(1,7)],opening=status_stock[s,0]/status_counts[s]) for s in range(6)])
if __name__=='__main__':
    from concurrent.futures import ProcessPoolExecutor
    curve=[2200,1600,1200,1000,800,700,500,400,300,250,250,200,200,150,150,100]
    split=tuple(Fraction(x*100,700) for x in (400,25,245,30))
    approved=[1500,1300,1100,1000,900,800,700,600,500,400,300,300,200,200,100,100]
    allocation=tuple(Fraction(x*100,950) for x in (500,50,300,100))
    concentrated=[2400,1800,1300,1000,800,600,500,400,300,250,200,150,100,100,50,50]
    new_budget=2_460_000_000
    new_allocation=tuple(Fraction(x*100,2460) for x in (1600,160,500,200))
    concentrated={"D1":[3000,2000,1500,1000,600,450,350,300,200,150,150,100,50,50,50,50],"D2":[3500,2500,1500,1000,400,300,200,100,100,100,100,100,25,25,25,25],"Sovereign":[3000,2000,1500,1000,400,350,300,250,150,150,100,100,100,100,100,100,50,50,50,50,25,25,25,25],"Federation":[3500,2200,1400,900,400,250,200,150,100,100,100,100,100,100,50,50,50,50,50,50,25,25,25,25]}
    reduced=tuple(Fraction(x*100,1720) for x in (1200,120,300,100))
    user_curves={"D1":[2300,1600,1200,1000,800,600,500,400,350,300,250,200,150,130,120,100],"D2":[2000,1600,1200,1000,800,700,600,500,400,300,200,200,150,150,100,100],"Sovereign":[3000,2000,1500,1000,400,400,300,300,150,150,150,150,100,100,50,50,25,25,25,25,25,25,25,25],"Federation":[3500,2200,1400,900,300,300,200,200,100,100,100,100,100,100,50,50,50,50,50,50,25,25,25,25]}
    def concentrate(weights, exponent):
        # Preserve a positive minimum and normalize exactly to basis points.
        raw=[w**exponent for w in weights]
        scaled=[1+v/sum(raw)*(10000-len(raw)) for v in raw]
        out=[int(v) for v in scaled]
        for j in sorted(range(len(out)),key=lambda j:scaled[j]-out[j],reverse=True)[:10000-sum(out)]:
            out[j]+=1
        assert sum(out)==10000 and min(out)>0
        return out
    from random import Random
    rng=Random(5701)
    bounds=[(250,600),(10,80),(100,350),(20,120)]+[(0.75,2.50)]*4
    center=(400,30,180,30,1.10,1.00,1.75,1.25)
    def candidate(base,scale):
        vals=[max(lo,min(hi,x+rng.uniform(-1,1)*(hi-lo)*scale)) for x,(lo,hi) in zip(base,bounds)]
        return tuple(int(round(x/5)*5) for x in vals[:4])+tuple(round(x,2) for x in vals[4:])
    def score(result):
        counts=[x['clubs'] for x in result['status_finance']]
        diag=[result['purchase_matrix'][i][i]/counts[i] for i in range(6)]
        return sum((x-1)**2 for x in diag)/6+100*max(0,0.99-result['coverage'])**2
    def submit(pool,params,seed):
        pools=params[:4]
        weights={k:concentrate(user_curves[k],e) if e!=1 else user_curves[k] for k,e in zip(('D1','D2','Sovereign','Federation'),params[4:])}
        return pool.submit(simulate,seed,75,25,sum(pools)*1_000_000,tuple(Fraction(x*100,sum(pools)) for x in pools),curve,approved,True,weights,False,False,False,True)
    results=[]
    screened={}
    with ProcessPoolExecutor(max_workers=2) as pool:
        for stage in range(2):
            base=center if stage==0 else min(screened,key=lambda p:score(screened[p]))
            candidates=list(dict.fromkeys([base]+[candidate(base,0.35 if stage==0 else 0.15) for _ in range(7)]))
            jobs=[(p,submit(pool,p,21)) for p in candidates if p not in screened]
            for p,job in jobs:
                result=job.result()
                screened[p]=result
                results.append(dict(scenario='YA-05A.57-screen',parameters=p,objective=score(result),**result))
        finalists=sorted(screened,key=lambda p:score(screened[p]))[:3]
        jobs=[(p,seed,submit(pool,p,seed)) for p in finalists for seed in (22,23)]
        for p in finalists:
            result=screened[p]
            results.append(dict(scenario='YA-05A.57-final',parameters=p,objective=score(result),**result))
        for p,seed,job in jobs:
            result=job.result()
            results.append(dict(scenario='YA-05A.57-final',parameters=p,objective=score(result),**result))
    print(json.dumps(results,indent=2))
