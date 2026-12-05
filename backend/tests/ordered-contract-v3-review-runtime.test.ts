import {test} from 'vitest';
import {runV3WriterReview} from './fixtures/v3-writer-runtime-review.ts';
test('disposable V3-only trigger review on actual 0069 D1 schema',()=>runV3WriterReview(false),90000);
