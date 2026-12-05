import {test} from 'vitest';
import {runMixedCandidate} from './fixtures/v2-mixed-candidate-runtime-review.ts';
test('canonical root resign after three V3 retractions and changed mandate on actual 0069 D1',()=>runMixedCandidate(false,false,false,false,false,false,false,false,false,'resign',true,false,false,null,true),120000);
