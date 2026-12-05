import {test} from 'vitest';
import {runMixedCandidate} from './fixtures/v2-mixed-candidate-runtime-review.ts';
test('bounded native D1 mixed contract resource profile and fail-closed caps',()=>runMixedCandidate(false,false,false,false,false,false,false,false,false,null,false,false,false,null,false,false,true),120000);
