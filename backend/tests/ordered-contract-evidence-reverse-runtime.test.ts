import {test} from 'vitest';
import {runOrderedEvidenceReview} from './fixtures/ordered-evidence-runtime-review.ts';
// Keep the comparison in a separate file to isolate the native D1 state.
test('PC-F1 ordered evidence uses real schema, fails closed and pins same-revision drift with reverse deferred receipt FK',()=>runOrderedEvidenceReview(true));
