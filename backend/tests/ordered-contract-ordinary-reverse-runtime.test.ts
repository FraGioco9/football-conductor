import {test} from 'vitest';
import {runOrdinaryWriterReview} from './fixtures/ordinary-writer-runtime-review.ts';
// Separate file: the native runner shares D1 state within a file.
test('PC-F1 exact ordinary writer review on disposable native D1 with reverse deferred receipt FK',()=>runOrdinaryWriterReview(true),90000);
