/** Existing DEV transport caps; separate from Worker authorization and HTTP route matching. */
import {isTrainingTransportPath} from './api-route-inventory.mjs';
/** One photo in the game format; the largest one released so far is under half of this. */
export const PORTRAIT_MAX_BYTES=1024*1024;
export const protectedResponseLimit=(path,publicRead=false)=>
 // Global search receives the public names for all seasons, not a 50-row page.
 publicRead&&path==="/api/player-names"?2097152:
 publicRead?524288:
 // Photo Review: one original WebP of at most 4 MiB as Base64, plus its metadata.
 path.split('?')[0]==='/api/dev/player-photo'?6291456:
 path==='/api/admin/support'?3145728:
 (path==='/api/admin/players'||path==='/api/admin/players/preview'||path==='/api/admin/players/draft')?2097152:
 (path==='/api/admin/club-licenses'||isTrainingTransportPath(path))?262144:65536;
