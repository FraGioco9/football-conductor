#!/usr/bin/env node
// GEN-FORMATION-01 one-time offline export transformation. No database or network access.
import {readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {isDeepStrictEqual} from 'node:util';
import {backfillFormationClubs,isFormationClubId} from '../backend/src/player-formation-club.mjs';
const [input,output,...extra]=process.argv.slice(2);
if(!input||!output||extra.length||resolve(input)===resolve(output))throw Error('Usage: node tools/backfill-player-formation-clubs.mjs input.json new-output.json');
const before=JSON.parse(readFileSync(input,'utf8'));
// A raw D1 payload alone does not establish current employment. The offline
// export must include the verified current club (or explicit null) per record.
if(!Array.isArray(before)||before.some(p=>!p||!Object.hasOwn(p,'clubKey')||p.clubKey===undefined))throw Error('Export must include authoritative clubKey (or null) for every player');
const result=backfillFormationClubs(before);
const strip=({formationClubId,...rest})=>rest;
if(!isDeepStrictEqual(before.map(strip),result.players.map(strip))||result.players.some((p,i)=>!isFormationClubId(p.formationClubId)||(before[i].formationClubId!=null&&before[i].formationClubId!==p.formationClubId)))throw Error('Formation-club integrity audit failed');
writeFileSync(output,JSON.stringify(result.players,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({total:before.length,...result.counts,unrelatedFieldsUnchanged:true}));
