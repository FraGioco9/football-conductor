"""Experimental market: no salary anchors or club elasticity."""
from collections import defaultdict
def allocate(offers,players,used,slots,counts,cap,status,quota,roles,y):
    # Each role's observed candidate quality distribution supplies relative scarcity.
    by_role=defaultdict(list)
    for s,p,origin in offers:
        for role,mult in [(p[11],1.)]+p[15]:
            by_role[role].append(s*mult)
    baseline={r:min(v) for r,v in by_role.items()}
    # A club budgets its open slots using available candidates, not fixed salaries.
    weights={r:sum(1+s-baseline[r] for s in v)/len(v) for r,v in by_role.items()}
    moves=new=0
    for s,p,origin in sorted(offers,key=lambda x:x[0],reverse=True):
        old=p[5];p[5]=-1;p[7]=0.
        bids=[]
        for k in ([origin] if origin>=0 else range(len(status))):
            if slots[k]>=sum(quota):continue
            remaining=max(0.,cap[k]-used[k])
            if remaining<=1e-10:continue
            reserve_all=sum((quota[i]-counts[k][i])*weights.get(i,1.) for i in range(len(roles)))
            for r,mult in [(p[11],1.)]+p[15]:
                if counts[k][r]>=quota[r]:continue
                weight=max(1.,1+s*mult-baseline[r])
                reserve=max(0.,reserve_all-weights.get(r,1.))
                bid=remaining*weight/(weight+reserve)
                bids.append((bid,k==old,mult,-k,k,r))
        if not bids:continue
        w,_,_,_,k,r=max(bids)
        p[16]=r
        p[5]=k;p[6]=y+(3 if origin>=0 else 2);p[7]=w
        used[k]+=w;slots[k]+=1;counts[k][r]+=1
        moves+=int(old>=0 and old!=k)
        if origin>=0:
            p[9]=y;players.append(p);new+=1
    return moves,new
