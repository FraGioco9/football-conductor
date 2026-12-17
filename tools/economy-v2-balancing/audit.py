"""Read-only S0 parameter sensitivity; no production/runtime config writes."""
import argparse
import hashlib
import json
from pathlib import Path
import zipfile

M = 1_000_000
STATUSES = ('Elite', 'High', 'Established', 'Developing', 'Modest')
COUNTS = (16, 32, 64, 96, 48)
ACADEMY = (25*M, 8*M, 4*M, 1_500_000, 500_000)
REVISION = '279503bdf89344e5cb1426244036174ec95d3403'
DIGESTS = {
    52841542: 'f1d26fafb6a7cfc51b82ae4db71e1c9d73ecdeb444254239bd1a568dd782fc09',
    3943702941: 'ef201d0c9e688fdabf713d0f5a5b118283873f502148347741c4d2876bc0779f',
    1268400334: 'd43ddfe17665d44f4c35e5e935ad1ffee23386147a337f2b346cd0fa5c73dac0',
    1100082976: 'f4dc314ac07c37c63493f91ba173389a34299ae490acca5ff03699227c3de3fd',
}
# All entries are millions of CC. Order: opening cash by status, D1/D2
# participation/points/placement, Sovereign/Federation. Academy unchanged.
SCENARIOS = {
    'B0': ((75,40,20,10,5), (120,120,160), (24,8,8), (450,150)),
    'B1': ((185,115,40,10,5), (120,120,160), (24,8,8), (450,150)),
    'B2': ((180,115,35,10,5), (200,90,110), (32,4,4), (450,150)),
    'B3': ((170,100,30,10,5), (320,120,160), (80,40,40), (450,150)),
    'B4': ((185,115,40,10,5), (200,120,160), (48,16,16), (450,150)),
    'B5': ((180,110,35,10,5), (240,96,144), (32,8,8), (450,150)),
    'B6': ((185,115,35,10,5), (240,96,144), (32,8,8), (450,150)),
}

def require(condition, message):
    if not condition:
        raise ValueError(message)

def digest(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, separators=(',', ':'), ensure_ascii=False).encode()).hexdigest()

def money(value):
    s = value['$cc']
    require(isinstance(s, str) and s.isascii() and s.isdecimal() and str(int(s)) == s, 'CC amount')
    return int(s)

def coverage(cash, g0, g1, o0, o1):
    x, y = o0-g0, o1-g1
    r0, r = max(0,x), max(0,x,x+y)
    return max(0,r0-cash), max(0,r-cash), max(0,cash-r)

def read_report(path):
    if path.suffix == '.zip':
        with zipfile.ZipFile(path) as z:
            require(len(z.namelist()) == 1 and z.testzip() is None, 'artifact ZIP integrity')
            value = json.loads(z.read(z.namelist()[0]))
    else:
        value = json.loads(path.read_text(encoding='utf-8'))
    seed = value['seed']
    claimed = value.pop('evidenceDigest')
    require(claimed == DIGESTS.get(seed) == digest(value), 'frozen report digest')
    require(value['revision'] == REVISION and value['scope'] == 'synthetic-CC-only', 'revision/scope')
    require(value['certification'] == 'NOT_CERTIFIED' and value['structuralReadback'] == {'status':'PASS','players':5888,'retained':0,'newPlayers':5888}, 'structural evidence')
    rows = value['finance']['rows']
    require(len(rows) == len({r['id'] for r in rows}) == 256, 'club cardinality')
    require(tuple(sum(r['clubStatus']==s for r in rows) for s in range(5)) == COUNTS, 'status counts')
    require(all(sum(r['division']==d for r in rows)==128 for d in (1,2)), 'division counts')
    out = []
    for r in rows:
        s, d = r['clubStatus'], r['division']
        c, g0, g1, o0, o1 = (money(r[k]) for k in ('C','G0','G1','O0','O1'))
        require(r['active'] is True and r['rosterCount']==23 and money(r['H'])==money(r['debt'])==0 and r['prefixes']==[], 'baseline roster/claims')
        require(c==SCENARIOS['B0'][0][s]*M and g0==(7_500_000 if d==1 else 1_500_000) and g1==1_500_000, 'baseline parameters')
        terms = r['obligationsByExpiry']
        require([t['endSeason'] for t in terms]==[1,2,3], 'contract expiry')
        a,b,e = (money(t['annual']) for t in terms)
        require((o0,o1)==(a+b+e,b+e), 'immutable salary obligations')
        require(coverage(c,g0,g1,o0,o1)==tuple(money(r[k]) for k in ('currentDeficit','deficit','spendable')), 'baseline independent coverage')
        out.append((seed,r['id'],s,d,o0,o1))
    return seed, out

def evaluate(rows, values):
    cash, d1, d2, cups = tuple(tuple(n*M for n in group) for group in values)
    require(d1[0]%16==d2[0]%16==0, 'exact participation split')
    results = []
    for seed,club,s,d,o0,o1 in rows:
        current, deficit, free = coverage(cash[s], (d1 if d==1 else d2)[0]//16, d2[0]//16, o0,o1)
        results.append((seed,club,s,current,deficit,free))
    return {
        'cashByStatus':cash, 'domestic':{'1':d1,'2':d2}, 'cups':cups, 'academyCosts':ACADEMY,
        'openingCash':sum(n*c for n,c in zip(COUNTS,cash)), 'annualEmissionMax':8*(sum(d1)+sum(d2))+sum(cups),
        'covered':sum(r[4]==0 for r in results),'currentDeficits':sum(r[3]>0 for r in results),
        'stressOnly':sum(r[3]==0 and r[4]>0 for r in results),'sumDeficit':sum(r[4] for r in results),
        'bySeed':{str(s):sum(r[0]==s and r[4]==0 for r in results) for s in DIGESTS},
        'byStatus':{name:{'covered':sum(r[2]==s and r[4]==0 for r in results),
                         'minSpendable':min(r[5] for r in results if r[2]==s),
                         'meanSpendable':sum(r[5] for r in results if r[2]==s)//(4*COUNTS[s]),
                         'canAffordOneAcademyAtListPriceBeforeAdditionalWages':sum(r[2]==s and r[5]>=ACADEMY[s] for r in results)}
                    for s,name in enumerate(STATUSES)},
    }

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('reports', type=Path, nargs=4)
    inputs=dict(read_report(p) for p in parser.parse_args().reports)
    require(set(inputs)==set(DIGESTS),'all four approved seeds exactly once')
    rows=[r for seed in DIGESTS for r in inputs[seed]]
    scenarios={key:evaluate(rows,values) for key,values in SCENARIOS.items()}
    baseline=scenarios['B0']
    require((baseline['covered'],baseline['sumDeficit'],baseline['currentDeficits'],baseline['stressOnly'])==(826,6532433000,55,143),'baseline aggregate')
    result={'schema':'ecov2-balance-s0-sensitivity-v1','revision':REVISION,'inputDigests':DIGESTS,
            'scope':'counterfactual opening admission only; NOT_CERTIFIED','players':23552,'clubSeedRows':len(rows),
            'salaryObligationsBySeed':{str(seed):{'S1':sum(r[4] for r in inputs[seed]),'S2Binding':sum(r[5] for r in inputs[seed])} for seed in DIGESTS},
            'scenarios':scenarios}
    print(json.dumps({**result,'reportDigest':digest(result)},sort_keys=True,indent=2))

if __name__=='__main__':
    main()
