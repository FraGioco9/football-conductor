import {test} from 'vitest';
import {runV3WriterReview} from './fixtures/v3-writer-runtime-review.ts';
test('disposable free-agent re-sign after effective V3 renewal release on actual 0069 D1 schema',()=>runV3WriterReview(true,true,true,true,true,true,true,true,true,true,false,false,false,false,false,true),90000);
