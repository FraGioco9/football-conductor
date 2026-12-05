import {test} from 'vitest';
import {runMixedCandidate} from './fixtures/v2-mixed-candidate-runtime-review.ts';
test('accepted checkpoint player index binds portable membership evidence to private head',()=>runMixedCandidate(false,false,false,false,false,false,false,false,false,null,false,false,true,'resign',false,false,false,true,true,true,true),120000);
