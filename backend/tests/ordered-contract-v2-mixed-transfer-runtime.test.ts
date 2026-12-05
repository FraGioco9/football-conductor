import {test} from 'vitest';
import {runMixedCandidate} from './fixtures/v2-mixed-candidate-runtime-review.ts';
test('private canonical mixed V2 mandate transfer preserves V3 signing history on actual 0069 D1',()=>runMixedCandidate(true),120000);
