import {test} from 'vitest';
import {runV3WriterReview} from './fixtures/v3-writer-runtime-review.ts';
test('disposable integrated pending renewal fail-closed and explicit V3 retraction on actual 0069 D1 schema',()=>runV3WriterReview(true,true,true,true,true,true,true,true,true,true,true,true),90000);
