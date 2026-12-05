import {test} from 'vitest';
import {runOrderedEvidenceReview} from './fixtures/ordered-evidence-runtime-review.ts';
test('PC-F1 ordered evidence uses real schema, fails closed and pins same-revision drift',()=>runOrderedEvidenceReview(false));
