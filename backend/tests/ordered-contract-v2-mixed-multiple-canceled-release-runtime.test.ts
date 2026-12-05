import {test} from 'vitest';
import {runMixedCandidate} from './fixtures/v2-mixed-candidate-runtime-review.ts';
test('private canonical mixed V2 release after two completed V3 retractions on actual 0069 D1',()=>runMixedCandidate(false,false,false,false,false,false,false,false,false,'release',true),120000);
