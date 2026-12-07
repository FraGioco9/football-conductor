"""R21 experimental primitives. Not a certified season simulator."""
import math
from collections import Counter

COUNTS = (16, 32, 48, 48, 48, 64)
PRICES = (299.99, 149.99, 49.99, 14.99, 4.99, .99)
CC_PER_EUR = 100_000
RETURN_BPS = 9000
TARGETS = tuple(round(p * CC_PER_EUR * RETURN_BPS / 10000) for p in PRICES)
BANDS = ((80,84),(74,79),(67,73),(60,66),(52,59),(42,51))
FIXED = ((1,2,2),(2,3,3),(2,3,4),(3,4,4),(4,5,5),(5,6,6))
PROBS = ((20,35,45,0,0,0),(5,30,65,0,0,0),(0,10,35,55,0,0),
         (0,0,10,35,55,0),(0,0,0,10,35,55),(0,0,0,2,23,75))
BETA = 5
PHASES = ((75,3),(120,5),(150,10))

def validate_bands(bands):
    if len(bands)!=6 or any(not (1<=lo<=hi<=99) for lo,hi in bands):
        raise ValueError("invalid bands")
    if any(bands[i][0]!=bands[i+1][1]+1 for i in range(5)):
        raise ValueError("bands must be ordered and contiguous")

def global_status(ranked_clubs):
    """Caller supplies canonical coefficient order, including tie breaks."""
    if len(ranked_clubs)!=256 or len(set(ranked_clubs))!=256:
        raise ValueError("expected 256 distinct clubs")
    return dict(zip(ranked_clubs,[s for s,n in enumerate(COUNTS) for _ in range(n)]))

def academy_tiers(rng,status):
    return (*FIXED[status],*rng.choices(range(1,7),weights=PROBS[status],k=2))

def expected_candidates():
    return tuple(sum(n*(f.count(t)+2*p[t-1]/100)
                     for n,f,p in zip(COUNTS,FIXED,PROBS)) for t in range(1,7))

def sample_quality(rng,tier,bands=BANDS):
    validate_bands(bands)
    lo,hi=bands[tier-1]
    return rng.choices(range(lo,hi+1),weights=range(hi-lo+1,0,-1))[0]

def apply_growth(previous,increment):
    """Monotonic scalar guard only; native progression certification pending."""
    if not (math.isfinite(previous) and 1<=previous<=99 and math.isfinite(increment) and increment>=0):
        raise ValueError("invalid growth")
    return min(99,previous+increment)

def academy_price(tier,age,expected_earnings=None):
    if not 1<=tier<=6 or age not in (16,17,18,19):
        raise ValueError("invalid cohort")
    if age==16:
        return PRICES[tier-1]
    if expected_earnings is None or not math.isfinite(expected_earnings) or expected_earnings<0:
        raise ValueError("cohort estimate required")
    return min(299.99,round(expected_earnings/(CC_PER_EUR * RETURN_BPS / 10000),2))

def self_test():
    import random
    validate_bands(BANDS)
    assert all(sum(p)==100 and sum(x>0 for x in p)==3 for p in PROBS)
    assert all(abs(a-b)<1e-8 for a,b in zip(expected_candidates(),(25.6,152,259.2,290.56,275.84,276.8)))
    assert Counter(global_status(list(range(256))).values())==dict(enumerate(COUNTS))
    rng=random.Random(21)
    for s in range(6):
        for _ in range(100):
            ts=academy_tiers(rng,s)
            assert len(ts)==5 and ts[:3]==FIXED[s]
            assert all(PROBS[s][t-1]>0 for t in ts[3:])
    assert apply_growth(98,3)==99
    assert TARGETS == (26999100, 13499100, 4499100, 1349100, 449100, 89100)
    assert academy_price(1,17,9000000)==100

if __name__=="__main__":
    self_test()
    print("R21 primitive checks passed; integrated certification pending")
