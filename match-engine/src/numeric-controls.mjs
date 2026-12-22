// DEV UI display only: SI physics, private impulses and public API remain m/s.
export const SPEED_KMH_PER_MPS=3.6;
export function speedToKmh(speedMps){
 if(typeof speedMps!=='number'||!Number.isFinite(speedMps))
  throw new TypeError('Finite physical speed in m/s required');
 return speedMps*SPEED_KMH_PER_MPS;
}
