import {test} from 'vitest';
import {runMixedCandidate} from './fixtures/v2-mixed-candidate-runtime-review.ts';
test('indexed accepted checkpoint structural admission matches full V2/V3 oracle with all atomic guards',()=>runMixedCandidate(false,false,false,false,false,false,false,false,false,null,false,false,true,'resign',false,false,false,true,true,true,true,false,false,false,false,true),120000);
