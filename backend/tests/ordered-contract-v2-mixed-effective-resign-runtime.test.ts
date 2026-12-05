import {test} from 'vitest';
import {runMixedCandidate} from './fixtures/v2-mixed-candidate-runtime-review.ts';
test('private canonical mixed V2 re-sign after release of sole effective V3 successor on actual 0069 D1',()=>runMixedCandidate(false,false,false,false,false,false,true,false,true),120000);
