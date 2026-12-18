import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {verify} from './perf-opt01.mjs';
function proof(extra={}){const body={status:'DIAGNOSTIC_COMPLETE',official:false,certification:'NOT_CERTIFIED',completedSeasons:1,requestedSeasons:1,annual:[{year:0},{year:1}],...extra};return {...body,reportSha256:createHash('sha256').update(JSON.stringify(body)).digest('hex')};}
test('identical proof',()=>assert.equal(verify(proof(),proof()),true));
test('different proof',()=>assert.throws(()=>verify(proof(),proof({seed:2}))));
test('HOLD rejected',()=>assert.throws(()=>verify(proof({status:'HOLD'}),proof({status:'HOLD'}))));
test('tampering rejected',()=>assert.throws(()=>verify(proof(),{...proof(),seed:2})));
