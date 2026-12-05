import {test} from 'vitest';
import {runMixedCandidate} from './fixtures/v2-mixed-candidate-runtime-review.ts';
test('canonical effective renewal chain, changed signing mandate, retraction, replacement and sealed history on actual 0069 D1',()=>runMixedCandidate(false,false,false,false,false,false,false,false,false,null,false,false,true),120000);
