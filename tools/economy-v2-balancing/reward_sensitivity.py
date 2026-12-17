"""Read-only domestic placement and initial-budget sensitivity; not match simulation."""
import argparse
import json
from pathlib import Path
from minimum_cash import M, COUNTS, DIGESTS, ACADEMY, digest, read, require

BUDGET = (90*M, 50*M, 20*M, 8*M, M)
D1 = (120*M, 112*M, 168*M)
D2 = (16*M, 12*M, 12*M)
CUPS = (450*M, 150*M)


def placement(pool, exponent):
    weights = [(17-rank)**exponent for rank in range(1,17)]
    denom = sum(weights)
    quotients = [divmod(pool*w, denom) for w in weights]
    result = [q for q, _ in quotients]
    missing = pool - sum(result)
    for i in sorted(range(16), key=lambda i: (-quotients[i][1], i))[:missing]:
        result[i] += 1
    require(sum(result)==pool and result==sorted(result, reverse=True), 'placement conservation/order')
    return {'rankRewards':result,'firstFour':sum(result[:4]),'lastFour':sum(result[-4:])}


def analyze(inputs):
    require(set(inputs)==set(DIGESTS),'all four original evidence seeds')
    rows = [r for seed in DIGESTS for r in inputs[seed]]
    free = sum(b*n for b,n in zip(BUDGET,COUNTS))
    emission = 8*(sum(D1)+sum(D2))+sum(CUPS)
    require(D1[0]%16==D2[0]%16==0,'participation divisibility')
    require(2*D1[0]<=sum(D1) and 2*D2[0]<=sum(D2),'participation cap')
    cohort = {}
    for seed, clubs in inputs.items():
        cash = [o0-(D1 if d==1 else D2)[0]//16+BUDGET[s] for _,club,s,d,o0,o1 in clubs]
        require(min(cash)>=0,'negative individual grant')
        require(all(c+(D1 if r[3]==1 else D2)[0]//16-r[4]==BUDGET[r[2]] for c,r in zip(cash,clubs)),'equal free budget')
        wages = [sum(r[4] for r in clubs if r[3]==d) for d in (1,2)]
        cohort[str(seed)] = {'openingCash':sum(cash),'freeBudget':free,'currentCovered':len(clubs),'wagesByDivision':wages,'maximumAnnualIssuanceMinusCurrentWages':emission-sum(wages)}
    stress = {}
    for pct in (0,25,50,75,100):
        # Hypothetical expenditure of free cash only, no new wage obligations,
        # no performance receipts, no forecast treated as admission or debt.
        deficits = [max(0,r[5]-D2[0]//16-BUDGET[r[2]]*(100-pct)//100) for r in rows]
        stress[str(pct)] = {'rows':sum(v>0 for v in deficits),'shortfallAcrossFourReplicas':sum(deficits)}
    result = {'scope':'counterfactual arithmetic only; NOT_CERTIFIED','inputDigests':DIGESTS,'clubSeedRows':len(rows),'budget':BUDGET,'domestic':[D1,D2],'cups':CUPS,'academy':ACADEMY,'annualEmissionMax':emission,'cohorts':cohort,'placementD1':{str(e):placement(D1[2],e) for e in (6,4,3,2)},'placementMainD1':placement(160*M,6),'futureStressByPercentFreeCashSpent':stress}
    return {**result,'reportDigest':digest(result)}


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('reports',nargs=4,type=Path)
    inputs=dict(read(p) for p in parser.parse_args().reports)
    print(json.dumps(analyze(inputs),sort_keys=True,indent=2))

if __name__=='__main__':
    main()
