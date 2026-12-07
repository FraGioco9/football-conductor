import argparse, csv, json, math, random
from pathlib import Path

N = [16,32,56,24,8,56,64]
W = [52.773,26.23,9.608142857,5.092333333,3.796,2.78,1.093]
BANDS = [(80,84),(73,79),(65,72),(56,64),(46,55)]
GAIN = [6.39,9.33,12.56,14.44,14.87]
HAZARD = [.02,.05,.12,.25,.45,.70,.90,1]
FIXED = [[0,1,1],[1,2,2],[2,3],[3,4],[4]*5]
VAR = [([0,1,2],[.1,.35,.55]),([1,2,3],[.1,.35,.55]),([2,3,4],[.2,.4,.4]),([3,4],[.25,.75]),([4],[1])]
STATUS = [j for j,n in enumerate(N) for _ in range(n)]
# Experimental primary-role quotas, not a canonical squad rule.
ROLES = ["GK","RB","CB","LB","RWB","LWB","DM","CM","AM","RM","LM","RW","LW","ST"]
WEIGHTS = [9,7,15,7,3,3,9,10,7,5,5,5,5,10]
QUOTA = [2,2,4,2,1,1,2,3,1,1,1,1,1,3]
assert sum(QUOTA)==25
def sample_roles(r):
    ids=list(range(len(ROLES))); weights=WEIGHTS.copy(); result=[]
    for _ in range(5):
        i=r.choices(range(len(ids)),weights)[0]
        result.append(ids.pop(i)); weights.pop(i)
    return result
def secondary_roles(r,role):
    adjacent={0:[],1:[4,2],2:[1,3,6],3:[5,2],4:[1,9],5:[3,10],6:[2,7],7:[6,8],8:[7,13],9:[4,11],10:[5,12],11:[9,13],12:[10,13],13:[8,11,12]}
    return [(i,r.choice([.95,1.,1.])) for i in adjacent[role] if r.random()<.30]
def skill(p):
    t,e,a,s,f = p[:5]
    return min(99,max(1,s+GAIN[t]*f*(1-math.exp(-p[10]/5))/(1-math.exp(-(36-e)/5))-.35*max(0,a-29)**1.5))
def run(seed,seasons,burn,rewards,limit,anchors=(.0825,.27,2.75,10),elasticity=.55,market=False):
    r=random.Random(seed)
    players=[]; pools=[[] for _ in STATUS]; annual=[]; careers=[]
    cap=[rewards[j]*limit for j in STATUS]
    groups=[[k for k,j in enumerate(STATUS) if j==i] for i in range(7)]
    def wage(s,j):
        a,b,c,d=anchors
        base=a*(b/a)**((s-60)/10) if s<=70 else b*(c/b)**((s-70)/15) if s<=85 else c*(d/c)**((s-85)/14)
        return base*(rewards[j]/rewards[0])**elasticity
    floors=[] if market else [wage(46,j) for j in range(7)]
    for y in range(seasons):
        used=[0.]*256; slots=[0]*256; counts=[[0]*len(ROLES) for _ in STATUS]; alive=[]; offers=[]; moves=0; new=0
        for p in players:
            p[2]+=1
            if p[5]>=0: p[10]+=1
            if p[2]>=33 and r.random()<HAZARD[min(p[2]-33,7)]:
                careers.append([p[0],p[1],p[8],p[9],y,p[12],p[13],p[14]])
                continue
            alive.append(p)
            if p[5]>=0 and p[6]>y:
                used[p[5]]+=p[7]; slots[p[5]]+=1; counts[p[5]][p[16] if market else p[11]]+=1
            else:
                offers.append((skill(p),p,-1))
        players=alive
        for k,j in enumerate(STATUS):
            st=[0,1,2,3,2,3,4][j]
            pools[k]=[p for p in pools[k] if p[2]+1<20]
            for p in pools[k]:
                p[2]+=1; p[1]=p[2]
            for t,role in zip(FIXED[st]+r.choices(*VAR[st],k=5-len(FIXED[st])),sample_roles(r)):
                lo,hi=BANDS[t]; a=r.choices([16,17,18,19],[.3,.35,.2,.15])[0]
                s=r.choices(range(lo,hi+1),range(hi-lo+1,0,-1))[0]
                f=math.exp((min(99,max(1,r.gauss(47,21)))-47)/60)/1.0726622836874586*.965
                pools[k].append([t,a,a,s,f,-1,0,0.,0.,y,0,role,s,[0]*7,0,secondary_roles(r,role) if market else [],role])
            offers.extend((p[3],p,k) for p in pools[k])
        r.shuffle(offers)
        if market:
            from market import allocate
            moves,new=allocate(offers,players,used,slots,counts,cap,STATUS,QUOTA,ROLES,y)
        else:
            for s,p,origin in sorted(offers,key=lambda x:x[0],reverse=True):
                old=p[5]; p[5]=-1; p[7]=0.
                for j in ([STATUS[origin]] if origin>=0 else sorted(range(7),key=lambda j:wage(s,j),reverse=True)):
                    w=wage(s,j)
                    candidates=[k for k in ([origin] if origin>=0 else groups[j]) if slots[k]<25 and counts[k][p[11]]<QUOTA[p[11]] and used[k]+w+floors[j]*(24-slots[k])<=cap[k]+1e-9]
                    if not candidates: continue
                    k=old if old in candidates else min(candidates,key=lambda k:used[k]/cap[k])
                    p[5]=k; p[6]=y+(3 if origin>=0 else 2); p[7]=w
                    used[k]+=w; slots[k]+=1; counts[k][p[11]]+=1; moves+=int(old>=0 and old!=k)
                    if origin>=0:
                        p[9]=y; players.append(p); new+=1
                    break
        for k in range(256):
            pools[k]=[p for p in pools[k] if p[5]<0]
            assert slots[k]<=25 and used[k]<=cap[k]+1e-8
            assert sum(counts[k])==slots[k] and all(x<=q for x,q in zip(counts[k],QUOTA))
        for p in players:
            p[8]+=p[7]
            if p[5]>=0:
                p[12]=max(p[12],skill(p)); p[13][STATUS[p[5]]]+=1
            else: p[14]+=1
        assert sum(slots)==sum(p[5]>=0 for p in players)
        if y>=burn:
            annual.append(dict(club_utilization=[used[k]/rewards[j] for k,j in enumerate(STATUS)],season=y,payroll=sum(used)*1e6,occupied=sum(slots),free=sum(p[5]<0 for p in players),moves=moves,activations=new,full_rosters=sum(s==25 for s in slots),clubs_two_gk=sum(c[0]>=2 for c in counts),active_skill_tail={str(t):sum(p[5]>=0 and skill(p)>=t for p in players) for t in (80,85,90,95,99)},role_vacancies=[sum(QUOTA[i]-c[i] for c in counts) for i in range(len(ROLES))],skill_status_counts=[[sum(p[5]>=0 and STATUS[p[5]]==j and lo<=skill(p)<hi for p in players) for j in range(7)] for lo,hi in [(0,55),(55,65),(65,75),(75,85),(85,100)]],status_payroll=[sum(used[k] for k in g)/len(g)*1e6 for g in groups]))
    complete=[dict(tier=t+1,age=a,earnings=e*1e6,activation=y,retirement=z,peak_skill=peak,status_seasons=exposure,free_seasons=free) for t,a,e,y,z,peak,exposure,free in careers if burn<=y<=seasons-25]
    return dict(seed=seed,seasons=seasons,burn=burn,model="experimental R18 budget offers" if market else "experimental R17 club payroll utilization",annual=annual,complete_careers=complete)
def main():
    p=argparse.ArgumentParser()
    p.add_argument("--market",action="store_true")
    p.add_argument("--seed",type=int,required=True)
    p.add_argument("--seasons",type=int,default=75)
    p.add_argument("--burn",type=int,default=30)
    p.add_argument("--config",default="scripts/economy/config.json")
    p.add_argument("--output",required=True)
    a=p.parse_args()
    if not 0<=a.burn<a.seasons<=150: p.error("invalid seasons/burn")
    c=json.loads(Path(a.config).read_text())
    rewards=c["rewards_millions"]; limit=c["salary_cap"]
    if len(rewards)!=7 or any(not math.isfinite(x) or x<=0 for x in rewards) or not 0<limit<=1: p.error("invalid config")
    result=run(a.seed,a.seasons,a.burn,rewards,1.0 if a.market else limit,market=a.market)
    out=Path(a.output); out.mkdir(parents=True,exist_ok=True)
    (out/"result.json").write_text(json.dumps(result,indent=2,allow_nan=False))
    with (out/"annual.csv").open("w",newline="") as f:
        rows=result["annual"]; w=csv.DictWriter(f,fieldnames=list(rows[0])); w.writeheader(); w.writerows(rows)
if __name__=="__main__": main()
