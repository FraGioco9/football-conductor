// Economy V2 — opening state (S0) for the calibration engine, with the opening ages
// the game plans for Season 0.
//
//   node tools/economy-v2-balancing/calibration-s0.mjs <seed> <output.json>
//
// The C1 `config.js` stays frozen and is not written: only the in-memory copy read by
// genesis gets other age counts. They come from the planner's own function and approved
// reference profile (stationary ages: every season about as many players retire as enter),
// scaled from its 6,400 players to the 5,888 of the calibration (256 clubs of 23).
// Everything else is the ordinary C1 genesis. Diagnostic only: not an S0 admission.

import {writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {approvedReferenceProfile,stationaryAgeQuotas} from '../world-bootstrap-791/planner.mjs';

export function openingAgeCounts(players){
 const profile=approvedReferenceProfile();
 return stationaryAgeQuotas(players,profile.entryWeights,profile.retirementHazards).ageCounts.map(x=>x.count);
}

async function main(seed,output){
 await import('../economy-v2-standalone/config.js');
 const config=JSON.parse(globalThis.ECOV2_CONFIG_JSON);
 config.population.ageCounts=openingAgeCounts(config.population.slots);
 globalThis.ECOV2_CONFIG_JSON=JSON.stringify(config);
 const genesis=await import('../economy-v2-standalone/genesis.mjs');
 const runtime=await import('../economy-v2-standalone/runtime.mjs');
 const scope='synthetic-CC-only',players=[];
 const inventory={scope,kind:'synthetic-retained-inventory',complete:true,players,inventoryDigest:await genesis.digest(players)};
 const opening=await genesis.prepareGenesis(seed,inventory,{scope,slotIds:[]});
 if(opening.status!=='SYNTHETIC_ADMISSION_ARITHMETIC_OK')throw new Error(`S0 ${seed}: ${opening.status} ${opening.stage??''} ${opening.reason??''}`);
 writeFileSync(output,globalThis.ECOV2_EXT.serialize(await runtime.openGenesis(opening,{humanShare:0})));
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const [,,seed,output]=process.argv;
 if(!/^\d+$/.test(seed??'')||!output){console.error('usage: calibration-s0.mjs <seed> <output.json>');process.exit(2);}
 await main(Number(seed),output);
}
