import {test} from 'vitest';
import {runMixedCandidate} from './fixtures/v2-mixed-candidate-runtime-review.ts';
test('private canonical mixed V2 acquisition candidate on disposable actual 0069 D1',()=>runMixedCandidate(false),120000);
