import {test} from 'vitest';
import {runMixedCandidate} from './fixtures/v2-mixed-candidate-runtime-review.ts';
test('bounded native prefix reuse and exact guard packing through watermark 128',()=>runMixedCandidate(false,false,false,false,false,false,false,false,false,null,false,false,false,null,false,false,true,false,false,true),120000);
