import {test} from 'vitest';
import {runV3WriterReview} from './fixtures/v3-writer-runtime-review.ts';
test('disposable mixed V2 free-agent signing and V3 history on actual 0069 D1 schema',()=>runV3WriterReview(true,true,true),90000);
