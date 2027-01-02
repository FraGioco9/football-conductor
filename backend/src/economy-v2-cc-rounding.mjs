// #1231: choose the band before rounding, then round half-up once.
const bands = [[25000n,250n],[50000n,500n],[100000n,1000n],[250000n,2500n],
 [500000n,5000n],[1000000n,10000n],[5000000n,50000n],[10000000n,100000n],
 [25000000n,250000n],[50000000n,500000n],[1000000000n,1000000n]];

export function roundEconomyCc(amount, denominator = 1n) {
 const step = bands.find(([upper]) => amount < upper * denominator)?.[1] ?? 10000000n;
 return ((2n * amount + denominator * step) / (2n * denominator * step)) * step;
}
