import assert from 'node:assert/strict';
import test from 'node:test';
import {readPlayerMarketClock} from '../src/player-market-clock.ts';
import type {WorldV1} from '../src/types.ts';

const generation='00000000-0000-4000-8000-000000000001';
const anchor='2030-01-01T00:00:00Z';
const configuration=JSON.stringify({worldGeneration:generation,seasonOneDayOneUtc:anchor});
const world=(day:number,seasonNumber=1):WorldV1=>({
 schemaVersion:1,generation,revision:0,seasonNumber,day,phase:'active'
});
const instant=(utc:string)=>Date.parse(utc)/1000;

test('market windows close exactly at midnight UTC for G13 and G35',()=>{
 assert.deepEqual(readPlayerMarketClock(world(12),instant('2030-01-12T23:59:59Z'),configuration),{
  status:'verified',window:{opensAtUtc:'2030-01-01T00:00:00.000Z',closesAtUtc:'2030-01-13T00:00:00.000Z'}
 });
 assert.deepEqual(readPlayerMarketClock(world(13),instant('2030-01-13T00:00:00Z'),configuration),{
  status:'verified',window:null
 });
 assert.deepEqual(readPlayerMarketClock(world(32),instant('2030-02-01T00:00:00Z'),configuration),{
  status:'verified',window:{opensAtUtc:'2030-02-01T00:00:00.000Z',closesAtUtc:'2030-02-04T00:00:00.000Z'}
 });
 assert.deepEqual(readPlayerMarketClock(world(34),instant('2030-02-03T23:59:59Z'),configuration),{
  status:'verified',window:{opensAtUtc:'2030-02-01T00:00:00.000Z',closesAtUtc:'2030-02-04T00:00:00.000Z'}
 });
 assert.deepEqual(readPlayerMarketClock(world(35),instant('2030-02-04T00:00:00Z'),configuration),{
  status:'verified',window:null
 });
});

test('missing anchor, a changed generation and a delayed world yield no UTC deadline',()=>{
 const now=instant('2030-01-13T00:00:00Z');
 assert.deepEqual(readPlayerMarketClock(world(12),now),{status:'unconfigured'});
 assert.deepEqual(readPlayerMarketClock(world(12),now,configuration),{status:'out_of_sync'});
 assert.deepEqual(readPlayerMarketClock({...world(13),generation:'other'},now,configuration),{status:'unavailable'});
 const invalid=JSON.stringify({worldGeneration:generation,seasonOneDayOneUtc:'2030-02-30T00:00:00Z'});
 assert.deepEqual(readPlayerMarketClock(world(13),now,invalid),{status:'unavailable'});
 assert.deepEqual(readPlayerMarketClock(world(1),now,'{}'),{status:'unavailable'});
 assert.deepEqual(readPlayerMarketClock(world(56),instant('2030-02-25T00:00:00Z'),configuration),{
  status:'verified',window:null
 });
 assert.deepEqual(readPlayerMarketClock(world(1,2),instant('2030-02-26T00:00:00Z'),configuration),{
  status:'verified',window:{opensAtUtc:'2030-02-26T00:00:00.000Z',closesAtUtc:'2030-03-10T00:00:00.000Z'}
 });
});
