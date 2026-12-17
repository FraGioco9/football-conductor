import {verifyEvidenceCheckout} from './verify-evidence-checkout.mjs';

const [seedArgument,expected,mode,...extra]=process.argv.slice(2);
const seed=Number(seedArgument);
if(String(seed)!==seedArgument||!Number.isSafeInteger(seed)||
 !/^[a-f0-9]{40}$/.test(expected??'')||(mode!==undefined&&mode!=='--full-cohort')||extra.length){
 throw Error('Usage: node run-genesis-evidence.mjs <approved new seed> <full-commit-sha> [--full-cohort]');
}

const {manifest}=await verifyEvidenceCheckout(expected);
if(!manifest.newSeeds.includes(seed))throw Error('Use an approved new seed');

const {digest,prepareGenesis}=await import('./genesis.mjs');
const {makeGenesisEvidence}=await import('./genesis-evidence.mjs');
const scope='synthetic-CC-only',players=[];
const inventory={scope,kind:'synthetic-retained-inventory',complete:true,players,inventoryDigest:await digest(players)};
const result=await prepareGenesis(seed,inventory,{scope,slotIds:[]},{stopAtFirstTargetBlock:mode!=='--full-cohort'});
process.stdout.write(globalThis.ECOV2_EXT.serialize(await makeGenesisEvidence(seed,expected,result))+'\n');
if(result.status!=='SYNTHETIC_ADMISSION_ARITHMETIC_OK')process.exitCode=2;
