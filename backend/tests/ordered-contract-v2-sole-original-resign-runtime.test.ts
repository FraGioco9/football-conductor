import {test} from 'vitest';
import {runMixedCandidate} from './fixtures/v2-mixed-candidate-runtime-review.ts';
test('canonical human and AI sole original release and re-sign on actual 0069 D1',()=>runMixedCandidate(false,false,true,false,false,false,false,false,false,null,false,false,false,null,false,true),120000);
