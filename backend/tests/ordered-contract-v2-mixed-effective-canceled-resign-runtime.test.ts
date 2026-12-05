import {test} from 'vitest';
import {runMixedCandidate} from './fixtures/v2-mixed-candidate-runtime-review.ts';
test('private canonical mixed V2 resign of effective V3 successor after two canceled siblings on actual 0069 D1',()=>runMixedCandidate(false,false,false,false,false,false,true,false,true,null,false,true),120000);
