import {test} from 'vitest';
import {runV3WriterReview} from './fixtures/v3-writer-runtime-review.ts';
test('disposable mixed V2 mandate/V3 renewal history on actual 0069 D1 schema',()=>runV3WriterReview(true),90000);
