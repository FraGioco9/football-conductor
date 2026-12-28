// ECOV2 — forward neutral calibration diagnostic runner.
//
// Drives the deterministic neutral forward calibration engine
// (./forward-calibration.mjs) over a cached S0 world state and prints
// one metric row per season (incrementally, so an interrupted run still yields
// data) followed by the full table.
//
// Diagnostic only: no C1 change, no certification, no I/O beyond reading the S0
// state file and writing to stdout.
//
// Usage:
//   node --experimental-strip-types tools/economy-v2-balancing/run-forward.mjs <seasons> <s0-state.json>
//
// <s0-state.json> is a year-0 world state with bigints serialized as {"$cc":"…"}.
// The current baseline uses the states made by ./calibration-s0.mjs (opening ages of
// the game); campaigns before 28 Dec 2026 used the certified C1 states. They are large
// and NOT committed: point this runner at a local copy. The path may also be given via the
// ECOV2_S0 environment variable.
//
// Metric units: upgrades = paid Academy players of the tier above; academy/issuance/wages/paid/unpaid/totCash/totDebt in CC billions
// (1bn = 1e9 CC); meanSuit = mean primary-role suitability; Gini = Gini of club
// cash; insolv = clubs with debt > 0.

import fs from 'node:fs';
import {pathToFileURL} from 'node:url';

const N=Number(process.argv[2]||1);
const s0Path=process.argv[3]||process.env.ECOV2_S0;
if(!s0Path){
 console.error('usage: node --experimental-strip-types tools/economy-v2-balancing/run-forward.mjs <seasons> <s0-state.json>');
 console.error('(or set ECOV2_S0 to the S0 state file path)');
 process.exit(2);
}

const {runForward}=await import(new URL('./forward-calibration.mjs',import.meta.url).href);
const rev=(k,v)=>(v&&typeof v==='object'&&typeof v.$cc==='string')?BigInt(v.$cc):v;
const s0=JSON.parse(fs.readFileSync(s0Path,'utf8'),rev);
const bn=x=>(Number(x)/1e9).toFixed(3);
const t0=Date.now();
const row=m=>`${m.season} | ${m.players} | ${m.retirements} | ${m.intake} | ${m.upgrades} | ${bn(m.academySpend)} | ${m.meanSuit} | ${bn(m.issuance)} | ${bn(m.wageSink)} | ${bn(m.wagesPaid)} | ${bn(m.unpaidWages)} | ${bn(m.totalCash)} | ${bn(m.totalDebt)} | ${m.insolvent} | ${m.giniCash}`;
console.log('seas|players|retire|intake|upgrades|academy|meanSuit|issuance|wages|paid|unpaid|totCash|totDebt|insolv|Gini');
const {metrics}=await runForward(s0,N,{onSeason:m=>console.log(row(m)+`  (+${((Date.now()-t0)/1000).toFixed(0)}s)`)});
console.log('\ntotal elapsed s:',((Date.now()-t0)/1000).toFixed(1));
console.log('\nseas|players|retire|intake|upgrades|academy|meanSuit|issuance|wages|paid|unpaid|totCash|totDebt|insolv|Gini');
for(const m of metrics)console.log(row(m));
