"""Selected Phase 2 parameter candidate, evaluated against frozen S0 evidence only."""
import argparse
import json
from fractions import Fraction
from pathlib import Path
from minimum_cash import M, COUNTS, DIGESTS, digest, read, require
from reward_sensitivity import placement

PARAMETERS = {
    'freeBudgetByStatus': (30*M,16*M,10*M,8*M,1_500_000),
    'domestic': ((144*M,144*M,192*M),(20*M,15*M,15*M)),
    'placementExponent': 3,
    'cups': (360*M,120*M),
    'academyCosts': (20*M,10*M,5*M,2_500_000,750_000),
    'coverage': 'current-season',
    'openingCash': 'current-wages-minus-G1-participation-plus-status-budget',
}

def academy_ceiling(s):
    x=Fraction(s-45,54)
    value=(20000+27000*x+24953000*x**8)*Fraction(115,100)*Fraction(2,3)
    step=500 if value<100000 else 1000 if value<1000000 else 10000
    return int((value/step+Fraction(1,2))//1)*step

def analyze(inputs):
    require(set(inputs)==set(DIGESTS),'all four frozen seeds')
    p=PARAMETERS
    b=p['freeBudgetByStatus']; d1,d2=p['domestic']; g=(d1[0]//16,d2[0]//16)
    require(d1[0]%16==d2[0]%16==0,'participation precision')
    require(2*d1[0]<=sum(d1) and 2*d2[0]<=sum(d2),'participation cap')
    free=sum(n*v for n,v in zip(COUNTS,b))
    emission=8*(sum(d1)+sum(d2))+sum(p['cups'])
    rows=[r for seed in DIGESTS for r in inputs[seed]]
    cohort={}; individual=[]
    for seed, clubs in inputs.items():
        cash=[r[4]-g[r[3]-1]+b[r[2]] for r in clubs]
        require(min(cash)>=0,'negative opening treasury')
        require(all(c+g[r[3]-1]-r[4]==b[r[2]] for c,r in zip(cash,clubs)),'post-G1 exact equality')
        wages=[sum(r[4] for r in clubs if r[3]==d) for d in (1,2)]
        require(sum(cash)+8*(d1[0]+d2[0])==sum(wages)+free,'opening reconciliation')
        cohort[str(seed)]={'openingCash':sum(cash),'minimumClubCash':min(cash),'currentCovered':len(clubs),'wagesByDivision':wages,'annualMaximumLessWages':emission-sum(wages),'D1MaximumLessWages':8*sum(d1)+sum(p['cups'])-wages[0],'D2MaximumLessWages':8*sum(d2)-wages[1]}
        individual.extend((r[2],c) for r,c in zip(clubs,cash))
    stress={}
    for pct in (0,25,50,75,100):
        deficits=[max(0,r[5]-g[1]-b[r[2]]*(100-pct)//100) for r in rows]
        stress[str(pct)]={'rows':sum(v>0 for v in deficits),'sumAcrossReplicas':sum(deficits)}
    affordability=[]
    for s,target in enumerate((85,81,76,69,60)):
        price=p['academyCosts'][s]; wage=academy_ceiling(target); cycle=b[s]*80//100
        require(price+wage<=cycle,'one extra plus full current salary exceeds ordinary AI cycle')
        affordability.append({'tier':s+1,'price':price,'upperTarget':target,'fullAnnualSalaryCeiling':wage,'currentSeasonPricePlusWage':price+wage,'ordinaryCycleBudget':cycle,'cycleRemainder':cycle-price-wage})
    oneExtraAll=sum(n*x for n,x in zip(COUNTS,p['academyCosts']))
    result={'scope':'selected parameter candidate; frozen-cohort arithmetic only; NOT_CERTIFIED','parameters':p,'inputDigests':DIGESTS,'clubSeedRows':len(rows),'players':23552,'freeBudgetTotal':free,'annualEmissionMax':emission,'guaranteedParticipationPerClub':g,'openingCashMean':sum(x['openingCash'] for x in cohort.values())//4,'cohorts':cohort,'cashRangeByStatus':[[min(c for s,c in individual if s==i),max(c for s,c in individual if s==i)] for i in range(5)],'placementD1':placement(d1[2],p['placementExponent']),'placementD2':placement(d2[2],p['placementExponent']),'futureStressByPercentFreeCashSpent':stress,'academyAffordability':affordability,'onePaidIntroductionEachCashSink':oneExtraAll}
    return {**result,'reportDigest':digest(result)}

def main():
    p=argparse.ArgumentParser(description=__doc__); p.add_argument('reports',nargs=4,type=Path)
    inputs=dict(read(f) for f in p.parse_args().reports)
    print(json.dumps(analyze(inputs),sort_keys=True,indent=2))

if __name__=='__main__': main()
