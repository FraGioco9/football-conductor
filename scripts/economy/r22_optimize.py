"""Exploratory policy search, not certification."""
import argparse,json,random
from r22_annual_market import simulate
from r21_rewards import KEYS

def evaluate(rows):
    violations=[]
    for r in rows:
        v=r['redemption_value_cc']
        violations.append(sum((r['insolvent_club_seasons']/(256*(r['seasons']-r['burn'])),r['outstanding_debt']/r['rewards_cc'],abs(r['spent_cc']/r['rewards_cc']-1),max(0,.99-r['occupancy']),max(0,.99-r['payroll']/r['rewards_cc']),abs(r['spent_cc']/v-.9) if v else 1,abs(r['eur_purchases_cc_equivalent']/v-.1) if v else 1,int(not r['rarity_pass']),int(not r['redemption_rarity_pass']))))
    feasible=all(r['insolvent_club_seasons']==0 and r['outstanding_debt']==0 and abs(r['spent_cc']/r['rewards_cc']-1)<=.005 and r['occupancy']>=.99 and r['payroll']/r['rewards_cc']>=.99 and r['rarity_pass'] and r['redemption_rarity_pass'] and r['redemption_value_cc']>0 and abs(r['spent_cc']/r['redemption_value_cc']-.9)<=.005 and abs(r['eur_purchases_cc_equivalent']/r['redemption_value_cc']-.1)<=.005 and abs(r['rewards_cc']/r['redemption_value_cc']-.9)<=.005 for r in rows)
    return feasible,max(violations)

def policies(count):
    rng=random.Random(2201)
    for budget in (500000000,750000000,1000000000):
        yield budget,[80,8,9,3],{k:list(range(n,0,-1)) for k,n in zip(KEYS,(16,16,24,24))}
    for _ in range(count):
        budget=rng.randrange(10,51)*50000000
        while True:
            d1=rng.randint(45,90)
            d2=rng.randint(3,25)
            sovereign=rng.randint(5,35)
            federation=100-d1-d2-sovereign
            if 1<=federation<=15 and d1>d2 and sovereign>federation:
                break
        split=[d1,d2,sovereign,federation]
        weights={}
        for k,n in zip(KEYS,(16,16,24,24)):
            p=rng.uniform(0,4)
            weights[k]=sorted([max(1,round(100*(i/n)**p*rng.uniform(.8,1.2))) for i in range(1,n+1)],reverse=True)
        yield budget,split,weights

if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('--count',type=int,default=12)
    p.add_argument('--seasons',type=int,default=75)
    p.add_argument('--burn',type=int,default=25)
    a=p.parse_args()
    results=[]
    for budget,split,weights in policies(a.count):
        rows=[simulate(s,a.seasons,a.burn,budget,split,rank_weights=weights) for s in (21,22,23)]
        feasible,loss=evaluate(rows)
        results.append(dict(budget=budget,split=split,weights=weights,feasible=feasible,loss=loss,rows=rows))
    print(json.dumps(sorted(results,key=lambda r:(not r['feasible'],-r['budget'] if r['feasible'] else r['loss'])),indent=2))
