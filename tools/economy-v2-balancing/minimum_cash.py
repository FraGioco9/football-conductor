"""Frozen-cohort S0 cash frontier; counterfactual, not admission or calibration."""
import argparse
import hashlib
import json
from pathlib import Path
import zipfile

M = 1_000_000
COUNTS = (16, 32, 64, 96, 48)
ACADEMY = (25*M, 8*M, 4*M, 1_500_000, 500_000)
DIGESTS = {52841542:'f1d26fafb6a7cfc51b82ae4db71e1c9d73ecdeb444254239bd1a568dd782fc09',3943702941:'ef201d0c9e688fdabf713d0f5a5b118283873f502148347741c4d2876bc0779f',1268400334:'d43ddfe17665d44f4c35e5e935ad1ffee23386147a337f2b346cd0fa5c73dac0',1100082976:'f4dc314ac07c37c63493f91ba173389a34299ae490acca5ff03699227c3de3fd'}
REVISION = '279503bdf89344e5cb1426244036174ec95d3403'
# Domestic amounts in millions: participation, points, placement. Cup pools fixed.
# 75% participation / 25% performance is a sensitivity assumption, not a rule.
SCENARIOS = {
    'M0': ((120,120,160),(24,8,8)),
    'M1': ((300,40,60),(30,5,5)),
    'M2': ((288,40,56),(42,7,7)),
    'M3': ((360,48,72),(36,6,6)),
    'M4': ((450,60,90),(45,7,8)),
    'M5': ((600,80,120),(60,10,10)),
    'M6': ((320,32,48),(32,4,4)),
    'BOUND': ((400,0,0),(40,0,0)),
}

def require(c, label):
    if not c: raise ValueError(label)

def digest(x):
    return hashlib.sha256(json.dumps(x,sort_keys=True,separators=(',',':'),ensure_ascii=False).encode()).hexdigest()

def cc(x):
    s=x['$cc']; require(isinstance(s,str) and s.isascii() and s.isdecimal() and str(int(s))==s,'amount'); return int(s)

def read(path):
    if path.suffix=='.zip':
        with zipfile.ZipFile(path) as z:
            require(len(z.namelist())==1 and z.testzip() is None,'ZIP integrity'); r=json.loads(z.read(z.namelist()[0]))
    else: r=json.loads(path.read_text(encoding='utf-8'))
    seed=r['seed']; h=r.pop('evidenceDigest')
    require(h==DIGESTS.get(seed)==digest(r),'evidence digest')
    require(r['revision']==REVISION and r['scope']=='synthetic-CC-only' and r['certification']=='NOT_CERTIFIED','scope/revision')
    require(r['structuralReadback']=={'status':'PASS','players':5888,'retained':0,'newPlayers':5888},'structural evidence')
    rows=r['finance']['rows']; require(len(rows)==len({x['id'] for x in rows})==256,'clubs')
    require(tuple(sum(x['clubStatus']==s for x in rows) for s in range(5))==COUNTS,'statuses')
    require(all(sum(x['division']==d for x in rows)==128 for d in (1,2)),'divisions')
    out=[]
    for x in rows:
        s,d=x['clubStatus'],x['division']; c,g0,g1,o0,o1=(cc(x[k]) for k in ('C','G0','G1','O0','O1'))
        require(x['active'] is True and x['rosterCount']==23 and cc(x['H'])==cc(x['debt'])==0 and x['prefixes']==[],'baseline claims')
        require(c==[75,40,20,10,5][s]*M and g0==(7_500_000 if d==1 else 1_500_000) and g1==1_500_000,'baseline parameters')
        a,b,e=(cc(t['annual']) for t in x['obligationsByExpiry'])
        require([t['endSeason'] for t in x['obligationsByExpiry']]==[1,2,3] and (o0,o1)==(a+b+e,b+e),'salary obligations')
        need=max(0,o0-g0,o0+o1-g0-g1)
        require(cc(x['deficit'])==max(0,need-c) and cc(x['spendable'])==max(0,c-need),'baseline arithmetic')
        out.append((seed,x['id'],s,d,o0,o1))
    return seed,out

def evaluate(rows, pools):
    d1,d2=tuple(tuple(v*M for v in group) for group in pools)
    require(d1[0]%16==d2[0]%16==0,'participation indivisible')
    g1=d2[0]//16
    needs=[(seed,club,s,d,o0,o1,max(0,o0-(d1 if d==1 else d2)[0]//16,o0+o1-(d1 if d==1 else d2)[0]//16-g1)) for seed,club,s,d,o0,o1 in rows]
    exact=[max(r[6] for r in needs if r[2]==s) for s in range(5)]
    # Lowest whole-million cash with a 1M minimum, preserving status order.
    practical=[max(M,((x+M-1)//M)*M) for x in exact]
    for s in range(3,-1,-1): practical[s]=max(practical[s],practical[s+1])
    require(all(practical[r[2]]>=r[6] for r in needs),'candidate deficit')
    # Minimality under the explicit rounding/floor/ordering constraints.
    for s in range(5):
        lower=practical[s]-M
        require(lower<M or lower<exact[s] or (s<4 and lower<practical[s+1]),'nonminimal cash')
    per_status=[]
    for s in range(5):
        vals=[practical[s]-r[6] for r in needs if r[2]==s]
        per_status.append({'minSpendable':min(vals),'meanSpendable':sum(vals)//len(vals),'affordListPriceBeforeWages':sum(v>=ACADEMY[s] for v in vals),'rows':len(vals)})
    wages={str(seed):[sum(r[4] for r in rows if r[0]==seed and r[3]==d) for d in (1,2)] for seed in DIGESTS}
    headroom={str(seed):[8*sum(d1)+600*M-w[0],8*sum(d2)-w[1]] for seed,w in [(s,wages[str(s)]) for s in DIGESTS]}
    return {'domestic':[d1,d2],'cups':[450*M,150*M],'academy':ACADEMY,'exactMinCash':exact,'roundedMinCash':practical,'exactOpeningCash':sum(x*n for x,n in zip(exact,COUNTS)),'roundedOpeningCash':sum(x*n for x,n in zip(practical,COUNTS)),'annualEmissionMax':8*(sum(d1)+sum(d2))+600*M,'guarantees':[d1[0]//16,d2[0]//16,g1],'covered':len(needs),'perStatus':per_status,'divisionMaximumRewardMinusS1Wages':headroom}

def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('reports',nargs=4,type=Path);inputs=dict(read(f) for f in p.parse_args().reports)
    require(set(inputs)==set(DIGESTS),'all four approved seeds')
    rows=[r for s in DIGESTS for r in inputs[s]]
    baseline=[max(0,max(0,r[4]-(7_500_000 if r[3]==1 else 1_500_000),r[4]+r[5]-(7_500_000 if r[3]==1 else 1_500_000)-1_500_000)-[75,40,20,10,5][r[2]]*M) for r in rows]
    require((sum(d==0 for d in baseline),sum(baseline))==(826,6532433000),'baseline totals')
    result={'scope':'S0 sensitivity only; NOT_CERTIFIED','inputRevision':REVISION,'inputDigests':DIGESTS,'clubSeedRows':len(rows),'players':23552,'scenarios':{name:evaluate(rows,pools) for name,pools in SCENARIOS.items()}}
    print(json.dumps({**result,'reportDigest':digest(result)},sort_keys=True,indent=2))

if __name__=='__main__': main()
