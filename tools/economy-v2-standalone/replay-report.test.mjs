import test from 'node:test';
import assert from 'node:assert/strict';
import {decodeReplayJson,makeReplayReport} from './replay-report.mjs';

test('offline replay preserves large integer amounts and rejects ambiguous envelopes',()=>{
 const parsed=decodeReplayJson('{"amount":{"$cc":"9007199254740993"}}');
 assert.equal(parsed.amount,9007199254740993n);
 assert.throws(()=>decodeReplayJson('{"$cc":"-0"}'),/canonico/);
 assert.throws(()=>decodeReplayJson('{"$cc":"42","other":true}'),/canonico/);
 assert.throws(()=>decodeReplayJson('{"__proto__":{}}'),/riservata/);
});

test('offline replay rejects a mismatched revision before opening genesis',async()=>{
 const input={schema:'ecov2-offline-replay-v1',scope:'synthetic-CC-only',revision:'old'};
 await assert.rejects(makeReplayReport(input,'expected'),/revisione/);
});
