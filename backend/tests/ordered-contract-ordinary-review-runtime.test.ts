import {test} from 'vitest';
import {runOrdinaryWriterReview} from './fixtures/ordinary-writer-runtime-review.ts';
test('PC-F1 exact ordinary writer review on disposable native D1',()=>runOrdinaryWriterReview(false),90000);
