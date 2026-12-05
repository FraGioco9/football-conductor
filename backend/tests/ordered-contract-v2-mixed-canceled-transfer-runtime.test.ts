import {test} from 'vitest';
import {runMixedCandidate} from './fixtures/v2-mixed-candidate-runtime-review.ts';
test('private canonical mixed V2 transfer after one completed V3 retraction on actual 0069 D1',()=>runMixedCandidate(false,false,false,false,false,false,false,false,false,'transfer'),120000);
