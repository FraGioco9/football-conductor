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
    d1=[16.5,12,10,9,8,7,6,5.5,5,4.5,4,3.5,3,2.5,2,1.5]
    d2=[22.5,17.5,12.5,10,8,6.5,5.5,4.5,3.5,2.5,2,1.5,1.25,1,.75,.5]
    intl=[18,13,9,9,6,6,6,6,3,3,3,3,2,2,2,2,1.25,1.25,1.25,1.25,.5,.5,.5,.5]
    weights=dict(zip(KEYS,([round(v*100) for v in w] for w in (d1,d2,intl,intl))))
    assert all(sum(w)==10000 for w in weights.values())
    yield 1600000000,[75,7.5,12.5,5],weights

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
