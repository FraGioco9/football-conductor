/** Existing DEV transport caps; separate from Worker authorization and HTTP route matching. */
import {isTrainingTransportPath} from './api-route-inventory.mjs';
export const protectedResponseLimit=(path,publicRead=false)=>publicRead?524288:
 // Photo Review: one original PNG of at most 4 MiB as Base64, plus its metadata.
 path.split('?')[0]==='/api/dev/player-photo'?6291456:
 path==='/api/admin/support'?3145728:
 (path==='/api/admin/players'||path==='/api/admin/players/preview'||path==='/api/admin/players/draft')?2097152:
 (path==='/api/admin/club-licenses'||isTrainingTransportPath(path))?262144:65536;
