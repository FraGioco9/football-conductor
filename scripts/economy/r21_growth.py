"""Experimental annual scalar growth, not production attribute XP."""
import math

def grow(suitability, age, aptitude, onset, training=1., sporting=1.):
    if not (1<=suitability<=99 and 16<=age<=39 and 1<=aptitude<=99 and 26<=onset<=29):
        raise ValueError("invalid player")
    if not all(math.isfinite(x) and 0<=x<=2 for x in (training,sporting)):
        raise ValueError("invalid exposure")
    age_factor=math.exp(-.025*(age-16)-.55*max(0,age-onset)**2)
    aptitude_factor=math.exp((aptitude-47)/40)
    difficulty=((99-suitability)/49)**0.5
    exposure=.4+.3*training+.3*sporting
    return min(99,suitability+0.9*age_factor*aptitude_factor*difficulty*exposure)

def self_test():
    assert math.isclose(grow(50,16,47,27),50.9)
    assert grow(99,16,47,27)==99
    assert grow(50,16,47,27)-50>grow(80,16,47,27)-80
    assert grow(50,16,80,27)>grow(50,16,20,27)
    assert grow(50,32,47,27)<grow(50,26,47,27)
    assert grow(50,16,47,27,0,0)<grow(50,16,47,27)
    for s in range(1,100):
        for a in range(16,40):
            assert s<=grow(s,a,99,29,2,2)<=99
if __name__=="__main__":
    self_test()
