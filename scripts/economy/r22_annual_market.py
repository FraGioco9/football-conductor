"""R22 funded baseline; separate CC and EUR purchasing channels."""
import random,json,argparse
from collections import Counter,defaultdict
from r21_world import opening_world,ROLES
from r21_model import PRICES,BANDS
from r21_growth import grow
from r21_lifecycle import academy
from r21_competitions import domestic
from r21_international import qualify,international,mobility
from r21_rewards import coefficient_status,rewards,KEYS

GROUPS=(ROLES[:1],ROLES[1:6],ROLES[6:11],ROLES[11:])
TARGET=(2,7,7,6)
MAX_TARGET=(3,8,8,7)
GROUP={r:i for i,rs in enumerate(GROUPS) for r in rs}
HAZARD=dict(zip(range(33,40),(.02,.05,.12,.25,.45,.70,1)))
PRICE=[round(p*100000) for p in PRICES]

def simulate(seed,seasons,burn,budget=1000000000,split=(60,20,13,7),power=1,rank_weights=None):
    assert 0<=burn<seasons
    rng=random.Random(seed)
    clubs,players=opening_world(seed)
    next_id=6401
    history=[]
    wallets=Counter()
    debt=Counter()
    eur_wallet=0
    agent_cc=0
    cumulative_cc=0
    wage_history=defaultdict(list)
    assert sum(split)==100 and min(split)>=0 and power>=1
    weights=rank_weights or {k:[i**power for i in range(n,0,-1)] for k,n in zip(KEYS,(16,16,24,24))}
    assert set(weights)==set(KEYS)
    assert all(len(weights[k])==n and min(weights[k])>=0 and sum(weights[k])>0 and all(a>=b for a,b in zip(weights[k],weights[k][1:])) for k,n in zip(KEYS,(16,16,24,24)))
    # Provisional competition split; not a canonical allocation.
    pools_cc=dict(zip(KEYS,[int(budget*x//100) for x in split[:3]]+[0]))
    pools_cc['Federation']=budget-sum(pools_cc.values())
    origins={}
    totals=Counter()
    generated=Counter()
    redeemed=Counter()
    stock=Counter()
    status_stock=Counter()
    status_stats=Counter()
    for year in range(1,seasons+1):
        roster=defaultdict(list)
        for p in players:
            if p.club>=0: roster[p.club].append(p)
        ratings={c["id"]:(sum(sorted((p.suitability for p in roster[c["id"]]),reverse=True)[:11])+40*max(0,11-len(roster[c["id"]])))/11 for c in clubs}
        # Independent prospective draws, never use realized results to bid.
        forecast=Counter()
        for _ in range(8):
            ft=domestic(clubs,ratings,rng)
            fa,fb=qualify(ft)
            fi={"Sovereign":international(fa,ratings,rng),"Federation":international(fb,ratings,rng)}
            forecast.update(rewards(ft,fi,pools_cc,weights))
        bid_budget={i:max(0,wallets[i]+forecast[i]//8-debt[i]) for i in ratings}
        commitments=Counter()
        eur_wallet+=budget//9
        survivors=[]
        retired=0
        for p in players:
            if p.age>=39 or rng.random()<HAZARD.get(p.age,0):
                retired+=1
                origins.pop(p.id,None)
            else:
                p.suitability=grow(p.suitability,p.age,p.aptitude,p.onset,training=float(p.club>=0),sporting=float(p.club>=0))
                p.age+=1
                survivors.append(p)
        players=survivors
        previous={p.id:p.club for p in players}
        for p in players: p.club=-1
        candidates,next_id=academy(clubs,rng,next_id,BANDS)
        # Experimental aggregate agent investment; no club EUR bailout.
        chosen=[]
        spent_cc=spent_eur=0
        # Global academy market: no origin/status eligibility restriction.
        # Demand signal from actual previous-season clearing wages, including
        # unsigned players at zero. No salary schedule or tier eligibility.
        # Rank candidates by absolute expected career surplus, not percentage ROI.
        means={k:(sum(v)+10*budget/6400)/(len(v)+10) for k,v in wage_history.items()}
        def surplus(c):
            q=c.player.suitability
            g=GROUP[c.player.role]
            survival=1.0
            value=0.0
            for age in range(16,40):
                value+=survival*means.get((g,int(q//5)),budget/6400)
                survival*=1-HAZARD.get(age,0)
                q=grow(q,age,47,28)
            return value-PRICE[c.tier-1]
        ordered=list(candidates)
        rng.shuffle(ordered)
        ordered.sort(key=surplus,reverse=True)
        next_wage_history=defaultdict(list)
        for c in ordered:
            if surplus(c)<=0: continue
            g=GROUP[c.player.role]
            cost=PRICE[c.tier-1]
            # Independent currency budgets; favor the channel furthest from its target.
            prefer_eur=spent_eur*9<spent_cc
            if cost<=eur_wallet and (prefer_eur or cost>agent_cc):
                eur_wallet-=cost
                spent_eur+=cost
            elif cost<=agent_cc:
                agent_cc-=cost
                spent_cc+=cost
                cumulative_cc+=cost
            elif cost<=eur_wallet:
                eur_wallet-=cost
                spent_eur+=cost
            else: continue
            players.append(c.player)
            origins[c.player.id]=c.tier
            chosen.append(c)
        # Competitive posted-price market: prices rise only on excess demand.
        # Reserve a funded place for each remaining roster slot.
        available=defaultdict(list)
        for p in players: available[GROUP[p.role]].append(p)
        for pool in available.values(): pool.sort(key=lambda p:(-p.suitability,p.id))
        remaining={c['id']:22 for c in clubs}
        slots={i:list(TARGET) for i in remaining}
        wages=Counter()
        transfers=0
        signed=defaultdict(list)
        # Conservative revenue floor, including possible relegation.
        # No borrowing against uncertain prize money.
        # Current division is known at contract signing.
        floors={c['id']:pools_cc['D'+str(c['division'])]//8*min(weights['D'+str(c['division'])])//sum(weights['D'+str(c['division'])]) for c in clubs}
        bid_budget={i:max(0,wallets[i]+int(floors[i])-debt[i]) for i in remaining}
        # Price discovery on batches of substitutes, with one offer per club
        # per round. Uncontested players clear at one accounting unit.
        expanded=False
        while any(available.values()):
            if not expanded and all(v==0 for v in remaining.values()):
                expanded=True
                for i in remaining:
                    remaining[i]=4
                    slots[i]=[hi-lo for hi,lo in zip(MAX_TARGET,TARGET)]
            proposals=defaultdict(list)
            for i in remaining:
                if remaining[i]<=0 or bid_budget[i]<remaining[i]: continue
                if expanded and bid_budget[i]<max(1,sum(commitments.values())//max(1,sum(len(v) for v in signed.values()))): continue
                cap=max(1,bid_budget[i]//remaining[i])
                options=[]
                for g in range(4):
                    if slots[i][g]<=0: continue
                    pool=available[g]
                    # Wealthier clubs can contest premium candidates;
                    # others can select an affordable substitute.
                    for rank,p in enumerate(pool[:64]):
                        options.append((p,g,rank))
                if not options: continue
                # Choose the best available alternative after accounting
                # for the competing bids already posted in this round.
                def utility(opt):
                    p,g,rank=opt
                    rival=max((v[0] for v in proposals.get(p.id, ())),default=0)
                    return (p.suitability if rival<cap else -1, -rank)
                p,g,_=max(options,key=utility)
                if utility((p,g,0))[0]<0: continue
                proposals[p.id].append((cap,rng.random(),i,g,p))
            if not proposals: break
            accepted=0
            for offers in proposals.values():
                offers.sort(key=lambda x:(x[0],x[1]),reverse=True)
                cap,_,i,g,p=offers[0]
                wage=min(cap,offers[1][0]+1) if len(offers)>1 else 1
                if wage>bid_budget[i]-remaining[i]+1: continue
                available[g].remove(p)
                bid_budget[i]-=wage
                commitments[i]+=wage
                wages[origins.get(p.id,0)]+=wage
                next_wage_history[g,int(p.suitability//5)].append(wage)
                slots[i][g]-=1
                remaining[i]-=1
                p.club=i
                signed[i].append(p.suitability)
                transfers+=int(p.id in previous and previous[p.id]>=0 and previous[p.id]!=i)
                accepted+=1
            if not accepted: break
        for p in players:
            if p.club<0: next_wage_history[GROUP[p.role],int(p.suitability//5)].append(0)
        wage_history=next_wage_history
        employed=[p for p in players if p.club>=0]
        roster=defaultdict(list)
        for p in employed: roster[p.club].append(p)
        ratings={i:(sum(sorted((p.suitability for p in roster[i]),reverse=True)[:11])+40*max(0,11-len(roster[i])))/11 for i in bid_budget}
        tables=domestic(clubs,ratings,rng)
        a,b=qualify(tables)
        intl={"Sovereign":international(a,ratings,rng),"Federation":international(b,ratings,rng)}
        annual_rewards=rewards(tables,intl,pools_cc,weights)
        wallets.update(annual_rewards)
        points={c:(32 if d==1 else 16)-rank for (_,d),row in tables.items() for rank,c in enumerate(row)}
        for row in intl.values():
            for rank,c in enumerate(row): points[c]+=24-rank
        history.append(points)
        coefficient,statuses=coefficient_status(history,5)
        order=sorted(coefficient,key=lambda i:(-coefficient[i],-points[i],i))
        clubs=[dict(c,status=statuses[c["id"]]) for c in mobility(clubs,tables,ratings,rng)]
        paid=0
        for i in commitments.keys() | debt.keys() | wallets.keys():
            due=commitments[i]+debt[i]
            payment=min(wallets[i],due)
            wallets[i]-=payment
            debt[i]=due-payment
            paid+=payment
        agent_cc+=paid
        assert min(wallets.values())>=0 and eur_wallet>=0 and agent_cc>=0
        assert sum(wallets.values())+agent_cc==year*budget-cumulative_cc
        assert len(employed)<=6656 and len({p.id for p in players})==len(players)
        if year>burn:
            totals.update(payroll=paid,contracted=sum(wages.values()),insolvent_club_seasons=sum(v>0 for v in debt.values()),transfers=transfers,free_agents=len(players)-len(employed),spent_cc=spent_cc,spent_eur=spent_eur,seasons=1,retired=retired,players=len(employed),opening_stock=sum(p.id<=6400 for p in players))
            totals['covered_min_slots']+=sum(min(22,len(v)) for v in roster.values())
            generated.update(c.tier for c in candidates)
            redeemed.update(c.tier for c in chosen)
            stock.update(origins.get(p.id,0) for p in employed)
            by_club=defaultdict(list)
            for p in employed: by_club[p.club].append(p)
            for c in clubs:
                st=c['status']; ps=by_club[c['id']]
                status_stats[st,'clubs']+=1
                status_stats[st,'players']+=len(ps)
                status_stats[st,'quality']+=sum(p.suitability for p in ps)
                status_stats[st,'xi']+=sum(sorted((p.suitability for p in ps),reverse=True)[:11])
                status_stats[st,'xi_count']+=min(11,len(ps))
                for p in ps: status_stock[st,origins.get(p.id,0)]+=1
    n=seasons-burn
    value=sum(redeemed[t]*PRICE[t-1] for t in range(1,7))/n
    return dict(split=split,power=power,rarity_pass=0<stock[1]<stock[2]<stock[3]<stock[4]<stock[5]<stock[6],redemption_rarity_pass=0<redeemed[1]<redeemed[2]<redeemed[3]<redeemed[4]<redeemed[5]<redeemed[6],seed=seed,seasons=seasons,burn=burn,occupancy=totals["covered_min_slots"]/(5632*n),mean_roster=totals["players"]/(256*n),
        retired_per_year=totals["retired"]/n,opening_stock_mean=totals["opening_stock"]/n,
        tiers=[dict(tier=t,generated=generated[t],redeemed=redeemed[t],redeemed_per_year=redeemed[t]/n,stock_mean=stock[t]/n,price_cc=PRICE[t-1]) for t in range(1,7)],
        status_rosters=[dict(status=st,tiers=[status_stock[st,t]/status_stats[st,'clubs'] for t in range(1,7)],unknown=status_stock[st,0]/status_stats[st,'clubs'],players=status_stats[st,'players']/status_stats[st,'clubs'],quality=status_stats[st,'quality']/max(1,status_stats[st,'players']),xi_quality=status_stats[st,'xi']/max(1,status_stats[st,'xi_count']),known_academy_value_cc=sum(status_stock[st,t]*PRICE[t-1] for t in range(1,7))/status_stats[st,'clubs']) for st in range(6)],
        redemption_value_cc=value,rewards_cc=budget,insolvent_club_seasons=totals['insolvent_club_seasons'],outstanding_debt=sum(debt.values()),contracted_payroll=totals['contracted']/n,spent_cc=totals['spent_cc']/n,eur_purchases_cc_equivalent=totals['spent_eur']/n,payroll=totals["payroll"]/n,transfers=totals["transfers"]/n,free_agents=totals["free_agents"]/n,agent_cc_balance=agent_cc,cc_balance=sum(wallets.values()),eur_balance_equivalent=eur_wallet,rewards_ratio=budget/value if value else None)

if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("--seasons",type=int,default=75)
    p.add_argument("--burn",type=int,default=15)
    p.add_argument("--budget",type=int,default=1000000000)
    p.add_argument("--split",type=int,nargs=4,default=[60,20,13,7])
    p.add_argument("--power",type=int,default=1)
    p.add_argument("--seeds",type=int,nargs="+",default=[21,22,23])
    a=p.parse_args()
    print(json.dumps([simulate(s,a.seasons,a.burn,a.budget,a.split,a.power) for s in a.seeds],indent=2))
