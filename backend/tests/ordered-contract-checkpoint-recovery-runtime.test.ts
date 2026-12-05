import {test} from 'vitest';
import {runMixedCandidate} from './fixtures/v2-mixed-candidate-runtime-review.ts';
test('durable review recovery reconstructs every segment with independent trusted tip and restarts producer',()=>runMixedCandidate(false,false,false,false,false,false,false,false,false,null,false,false,true,'resign',false,false,false,true,true,true,true,true,true),120000);
