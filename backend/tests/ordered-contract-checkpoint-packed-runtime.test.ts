import {test} from 'vitest';
import {runMixedCandidate} from './fixtures/v2-mixed-candidate-runtime-review.ts';
test('packed checkpoint guards preserve deep mixed history and atomic corruption rejection',()=>runMixedCandidate(false,false,false,false,false,false,false,false,false,null,false,false,true,'resign',false,false,false,true,true,true),120000);
