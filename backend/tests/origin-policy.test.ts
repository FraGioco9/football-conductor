import assert from 'node:assert/strict';
import test from 'node:test';
import {ApiError} from '../src/errors.ts';
import {requireMutationOrigin} from '../src/origin-policy.ts';

test('only exact configured origin passes, no missing, null, subdomain or suffix',()=>{
  assert.doesNotThrow(()=>requireMutationOrigin('https://app.example.invalid','https://app.example.invalid'));
  for (const origin of [null,'null','http://app.example.invalid','https://evil.app.example.invalid','https://app.example.invalid.evil.test','https://app.example.invalid:444','https://other.invalid'])
    assert.throws(()=>requireMutationOrigin(origin,'https://app.example.invalid'),(e:unknown)=>e instanceof ApiError && e.status===403);
});
test('malformed or credentialed source configuration fails closed',()=>{
  for (const config of ['','https://a.invalid/path','https://user:pass@a.invalid','https://a.invalid?x=1','ftp://a.invalid'])
    assert.throws(()=>requireMutationOrigin('https://a.invalid',config),(e:unknown)=>e instanceof ApiError && e.status===503);
});
