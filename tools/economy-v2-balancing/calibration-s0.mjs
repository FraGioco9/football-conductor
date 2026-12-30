// Economy V2 — opening state (S0) for the calibration engine, with the opening ages
// the game plans for Season 0.
//
//   node tools/economy-v2-balancing/calibration-s0.mjs <seed> <output.json>
//
// Opening ages come from the approved planner profile, scaled to the standalone
// population. The standalone manifest already carries these counts.

import {writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {approvedReferenceProfile,stationaryAgeQuotas} from '../world-bootstrap-791/planner.mjs';

export function openingAgeCounts(players){
 const profile=approvedReferenceProfile();
 return stationaryAgeQuotas(players,profile.entryWeights,profile.retirementHazards).ageCounts.map(x=>x.count);
}

async function main(seed,output){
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
