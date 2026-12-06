"""Experimental market: no salary anchors or club elasticity."""
from collections import defaultdict
def allocate(offers,players,used,slots,counts,cap,status,quota,roles,y):
    # Each role's observed candidate quality distribution supplies relative scarcity.
    by_role=defaultdict(list)
    for s,p,origin in offers:
        by_role[p[11]].append(s)
    baseline={r:min(v) for r,v in by_role.items()}
    # A club budgets its open slots using available candidates, not fixed salaries.
    weights={r:sum(1+s-baseline[r] for s in v)/len(v) for r,v in by_role.items()}
    moves=new=0
    for s,p,origin in sorted(offers,key=lambda x:x[0],reverse=True):
        old=p[5];p[5]=-1;p[7]=0.
        r=p[11]
        bids=[]
        for k in ([origin] if origin>=0 else range(len(status))):
            if slots[k]>=sum(quota) or counts[k][r]>=quota[r]:continue
            remaining=max(0.,cap[k]-used[k])
            if remaining<=1e-10:continue
            weight=1+s-baseline[r]
            reserve=sum((quota[i]-counts[k][i]-(i==r))*weights.get(i,1.) for i in range(len(roles)))
            bid=remaining*weight/(weight+reserve)
            bids.append((bid,k==old,-k,k))
        if not bids:continue
        w,_,_,k=max(bids)
        p[5]=k;p[6]=y+(3 if origin>=0 else 2);p[7]=w
        used[k]+=w;slots[k]+=1;counts[k][r]+=1
        moves+=int(old>=0 and old!=k)
        if origin>=0:
            p[9]=y;players.append(p);new+=1
    return moves,new
