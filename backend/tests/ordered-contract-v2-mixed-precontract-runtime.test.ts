import {test} from 'vitest';
import {runMixedCandidate} from './fixtures/v2-mixed-candidate-runtime-review.ts';
test('private canonical mixed V2 original precontract for human and AI on actual 0069 D1',()=>runMixedCandidate(false,false,false,false,true),120000);
