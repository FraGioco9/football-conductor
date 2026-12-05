import {test} from 'vitest';
import {runMixedCandidate} from './fixtures/v2-mixed-candidate-runtime-review.ts';
test('canonical deep V3 episode release with changed historical and current mandates on actual 0069 D1',()=>runMixedCandidate(false,false,false,false,false,false,false,false,false,null,false,false,true,'release'),120000);
