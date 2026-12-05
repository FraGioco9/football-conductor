import {test} from 'vitest';
import {runMixedCandidate} from './fixtures/v2-mixed-candidate-runtime-review.ts';
test('full-evidence in-memory checkpoint producer on deep mixed genealogy, retraction, mandate change, release and re-sign',()=>runMixedCandidate(false,false,false,false,false,false,false,false,false,null,false,false,true,'resign',false,false,false,true),120000);
