import {test} from 'vitest';
import {runV3WriterReview} from './fixtures/v3-writer-runtime-review.ts';
test('disposable free-agent re-sign after original release and V3 retractions on actual 0069 D1 schema',()=>runV3WriterReview(true,true,true,true,true,true,true,true,true,true,true,true,true,false,true),90000);
