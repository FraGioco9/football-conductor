import type {Database} from '../../database.ts';
import {readDeterministicGenerationDomains,requireDomainVersion,type DeterministicDomainVersion} from '../../deterministic-generation-domains.mjs';
import {progressionPreimage,type ProgressionDomain} from './progression-domains.ts';
// Private, injected key binding. No key provisioning, environment bindings or HTTP entry points.
import {createPrivateDraw,createProgressionRuleset,type Ruleset,type DrawWord} from './attribute-xp.ts';
const encoder=new TextEncoder();
const hex=(bytes:ArrayBuffer)=>Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('');
export async function progressionDigest(value:unknown){
 return hex(await crypto.subtle.digest('SHA-256',encoder.encode(JSON.stringify(value))));
}
export function progressionDomainDigest(domain:ProgressionDomain,version:DeterministicDomainVersion,parts:readonly unknown[]){
 return progressionDigest(progressionPreimage(domain,version,parts));
}
type BoundContext=Readonly<{rules:Ruleset;keyVersion:string;keyCheck:string;rulesetHash:string;draw:DrawWord;domainVersion:DeterministicDomainVersion}>;
export type ProgressionContext=Readonly<{keyVersion:string;rulesetVersion:string}>;
const bindings=new WeakMap<ProgressionContext,BoundContext>();
/** Explicit historical key version; no fallback or rotation of initialized identities. */
export async function createPrivateProgressionContext(rules:Ruleset,keyVersion:string,key:CryptoKey,domainVersion:DeterministicDomainVersion=1):Promise<ProgressionContext>{
 requireDomainVersion(domainVersion);
 if(typeof keyVersion!=='string'||!keyVersion.trim()||keyVersion.length>128||keyVersion!==keyVersion.trim())throw Error('invalid private key version');
 const alg=key?.algorithm as HmacKeyAlgorithm|undefined;
 if(!key||key.type!=='secret'||key.extractable||alg?.name!=='HMAC'||alg.hash.name!=='SHA-256'||alg.length<256||!key.usages.includes('sign'))throw Error('invalid private progression key');
 const fixed=createProgressionRuleset(rules.version,rules.referenceThresholds,rules.variationBps);
 const rulesetHash=await progressionDomainDigest('ruleset',domainVersion,[fixed.version,fixed.referenceThresholds,fixed.variationBps]);
 // Domain separation; stored verifier binds version to material, not the secret itself.
 const keyCheck=hex(await crypto.subtle.sign('HMAC',key,encoder.encode(JSON.stringify(progressionPreimage('keyCheck',domainVersion,[keyVersion])))));
 const context=Object.freeze({keyVersion,rulesetVersion:fixed.version});
 bindings.set(context,Object.freeze({rules:fixed,keyVersion,keyCheck,rulesetHash,draw:createPrivateDraw(key,domainVersion),domainVersion}));
 return context;
}
/** Internal-only; a serialized context or caller-supplied draw cannot be accepted. */
export function requirePrivateProgressionContext(context:ProgressionContext):BoundContext{
 const bound=bindings.get(context);
 if(!bound)throw Error('unbound private progression context');
 return bound;
}

/** Durable adapters select the immutable generation domain; raw context or
 * unknown version never authorizes a new hash domain. */
export async function createGenerationPrivateProgressionContext(db:Database,generation:string,rules:Ruleset,keyVersion:string,key:CryptoKey){
 const {progressionVersion}=await readDeterministicGenerationDomains(db,generation);
 return createPrivateProgressionContext(rules,keyVersion,key,progressionVersion);
}
export async function requireGenerationProgressionContext(db:Database,generation:string,context:ProgressionContext){
 const bound=requirePrivateProgressionContext(context);
 const {progressionVersion}=await readDeterministicGenerationDomains(db,generation);
 if(bound.domainVersion!==progressionVersion)throw Error('progression generation domain conflict');
 return bound;
}
