// OPT-02/06/07: exact-source transformations for the opt-in diagnostic shadow only.
// No changes to the canonical runtime or to pinned progression sources.
const patches={
  "lifecycle.js": [
    [
      " const draft=structuredClone(state);draft.lastAt=event.at;draft.lastOrder=event.order;\n // Use the closed reducer, never a caller-provided function or claimed cash effect.\n const result=E.transact(state,event,work=>{\n  Object.assign(work,draft);",
      " // E.transact owns the sole isolated draft; update the clock on that draft.\n // Use the closed reducer, never a caller-provided function or claimed cash effect.\n const result=E.transact(state,event,work=>{\n  work.lastAt=event.at;work.lastOrder=event.order;"
    ]
  ],
  "domain.js": [
    [
      "function canonical(x){if(typeof x===\"bigint\")return {\"$cc\":x.toString()};if(Array.isArray(x))return x.map(canonical);if(x&&typeof x===\"object\")return Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])]));return x;}",
      "function canonical(x){\n if(typeof x===\"bigint\")return {\"$cc\":x.toString()};\n if(Array.isArray(x))return x.map(canonical);\n if(x&&typeof x===\"object\"){\n  const out={};\n  for(const k of Object.keys(x).sort()){\n   const value=canonical(x[k]);\n   if(k===\"__proto__\")Object.defineProperty(out,k,{value,enumerable:true,writable:true,configurable:true});\n   else out[k]=value;\n  }\n  return out;\n }\n return x;\n}"
    ]
  ],
  "genesis.mjs": [
    [
      "export async function digest(value){const a=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(E.serialize(value)));return Array.from(new Uint8Array(a),b=>b.toString(16).padStart(2,'0')).join('');}",
      "export async function digest(value){return optHash('sha256').update(E.serialize(value),'utf8').digest('hex');}"
    ],
    [
      "import clubsCatalog",
      "import {createHash as optHash} from 'node:crypto';\nimport clubsCatalog"
    ],
    [
      "'../../backend/src/domain/progression/attribute-xp.ts'",
      "'./attribute-xp.ts'"
    ],
    [
      "'../../backend/src/domain/progression/numerical-rules.ts'",
      "'./numerical-rules.ts'"
    ]
  ],
  "attribute-xp.ts": [
    [
      "function assertRuleset(rules:Ruleset){",
      "const checkedRules=new WeakSet<Ruleset>();\nfunction assertRuleset(rules:Ruleset){\n if(checkedRules.has(rules))return;"
    ],
    [
      " assertRuleset(rules);\n return rules;",
      " assertRuleset(rules);checkedRules.add(rules);\n return rules;"
    ],
    [
      "from './progression-domains.ts'",
      "from '../../backend/src/domain/progression/progression-domains.ts'"
    ],
    [
      "from '../../deterministic-generation-domains.mjs'",
      "from '../../backend/src/deterministic-generation-domains.mjs'"
    ],
    [
      "from '../../players-generator-core.mjs'",
      "from '../../backend/src/players-generator-core.mjs'"
    ]
  ],
  "numerical-rules.ts": [
    [
      "from '../../players-generator-core.mjs'",
      "from '../../backend/src/players-generator-core.mjs'"
    ],
    [
      "export function createNumericalProgressionRuleset(){",
      "let fixedRules:ReturnType<typeof createProgressionRuleset>|undefined;\nexport function createNumericalProgressionRuleset(){\n if(fixedRules)return fixedRules;"
    ],
    [
      "return createProgressionRuleset(PROGRESSION_RULESET_VERSION,thresholds,THRESHOLD_VARIATION_BPS);",
      "return fixedRules=createProgressionRuleset(PROGRESSION_RULESET_VERSION,thresholds,THRESHOLD_VARIATION_BPS);"
    ]
  ],
  "position-allocation.ts": [
    [
      "from '../../players-generator-core.mjs'",
      "from '../../backend/src/players-generator-core.mjs'"
    ],
    [
      "const zeros=()=>Object.fromEntries(PROGRESSION_ATTRIBUTES.map(a=>[a,0]));",
      "const zeroTemplate=Object.freeze(Object.fromEntries(PROGRESSION_ATTRIBUTES.map(a=>[a,0])));\nconst zeros=()=>({...zeroTemplate});\nconst roleCache=new Map<string,Allocation>();\nconst mixCache=new Map<string,ExactWeights>();\nconst roleExactCache=new WeakMap<Allocation,ExactWeights>();\nconst checkedNatural=new WeakSet<NaturalAllocationRules>();\nfunction bounded<T>(cache:Map<string,T>,key:string,value:T):T{\n if(cache.size>=2048)cache.delete(cache.keys().next().value!);\n cache.set(key,value);return value;\n}"
    ],
    [
      " return Object.freeze({weights:Object.freeze({...weights}),secondaryShareBps:Object.freeze([...secondaryShareBps])});",
      " const result=Object.freeze({weights:Object.freeze({...weights}),secondaryShareBps:Object.freeze([...secondaryShareBps])});checkedNatural.add(result);return result;"
    ],
    [
      " const p=getPositionAttributeProfile(position);\n const tiers=",
      " const cacheKey=JSON.stringify([position,w.essential,w.support,w.additional,w.other,w.outfieldKeeper]);\n const cached=roleCache.get(cacheKey);if(typeof position==='string'&&cached)return cached;\n const p=getPositionAttributeProfile(position);\n const tiers="
    ],
    [
      " return Object.freeze(Object.fromEntries(PROGRESSION_ATTRIBUTES.map(a=>[a,\n  position!=='GK'&&a.startsWith('gk_')?w.outfieldKeeper:\n  p.essential.includes(a)?w.essential:p.support.includes(a)?w.support:p.additional.includes(a)?w.additional:w.other\n ])));",
      " const result=Object.freeze(Object.fromEntries(PROGRESSION_ATTRIBUTES.map(a=>[a,\n  position!=='GK'&&a.startsWith('gk_')?w.outfieldKeeper:\n  p.essential.includes(a)?w.essential:p.support.includes(a)?w.support:p.additional.includes(a)?w.additional:w.other\n ])));\n return typeof position==='string'?bounded(roleCache,cacheKey,result):result;"
    ],
    [
      " const valid=createNaturalAllocationRules(rules.weights,rules.secondaryShareBps);",
      " const valid=checkedNatural.has(rules)?rules:createNaturalAllocationRules(rules.weights,rules.secondaryShareBps);"
    ],
    [
      " const weights=roles.map(role=>roleAllocationWeights(role,valid.weights));",
      " const key=JSON.stringify([roles,valid.weights.essential,valid.weights.support,valid.weights.additional,valid.weights.other,valid.weights.outfieldKeeper,secondary]);\n const cacheable=roles.every(role=>typeof role==='string');\n const cached=cacheable?mixCache.get(key):undefined;if(cached)return cached;\n const weights=roles.map(role=>roleAllocationWeights(role,valid.weights));"
    ],
    [
      " return Object.fromEntries(PROGRESSION_ATTRIBUTES.map(a=>[a,weights.reduce((sum,w,i)=>{\n  const share=BigInt(i===0?(10000-secondary)*Math.max(1,n):secondary);\n  return sum+share*BigInt(w[a])*(denom/totals[i]);\n },0n)]));",
      " const factors=totals.map((t,i)=>BigInt(i===0?(10000-secondary)*Math.max(1,n):secondary)*(denom/t));\n const result=Object.freeze(Object.fromEntries(PROGRESSION_ATTRIBUTES.map(a=>[a,weights.reduce((sum,w,i)=>sum+BigInt(w[a])*factors[i],0n)])));\n return cacheable?bounded(mixCache,key,result):result;"
    ],
    [
      " if(denominator===0n){check(units===0,'no eligible allocation weight');return out;}\n let remainder=BigInt(units);",
      " if(denominator===0n){check(units===0,'no eligible allocation weight');return out;}\n if(units===0)return out;\n let remainder=BigInt(units);"
    ],
    [
      " const support=Object.fromEntries(PROGRESSION_ATTRIBUTES.map(a=>[a,attributes[a]===99?0n:weights[a]??0n]));",
      " if(loss===0)return Object.freeze({allocated:Object.freeze(initial),grossUnits,initiallySaturatedUnits:0,recoveredUnits:0,discardedUnits:0});\n const support=Object.fromEntries(PROGRESSION_ATTRIBUTES.map(a=>[a,attributes[a]===99?0n:weights[a]??0n]));"
    ],
    [
      " return recover(grossUnits,Object.fromEntries(Object.entries(roleAllocationWeights(position,w)).map(([a,n])=>[a,BigInt(n)])),attributes);",
      " const weights=roleAllocationWeights(position,w);\n let exact=roleExactCache.get(weights);\n if(!exact){exact=Object.freeze(Object.fromEntries(Object.entries(weights).map(([a,n])=>[a,BigInt(n)])));roleExactCache.set(weights,exact);}\n return recover(grossUnits,exact,attributes);"
    ]
  ],
  "runtime.mjs": [
    [
      "'../../backend/src/domain/progression/attribute-xp.ts'",
      "'./attribute-xp.ts'"
    ],
    [
      "'../../backend/src/domain/progression/numerical-rules.ts'",
      "'./numerical-rules.ts'"
    ]
  ],
  "canonical-adapters.mjs": [
    [
      "'../../backend/src/domain/progression/attribute-xp.ts'",
      "'./attribute-xp.ts'"
    ],
    [
      "'../../backend/src/domain/progression/numerical-rules.ts'",
      "'./numerical-rules.ts'"
    ],
    [
      "'../../backend/src/domain/progression/position-allocation.ts'",
      "'./position-allocation.ts'"
    ]
  ],
  "daily-adapter.ts": [
    [
      "'../../backend/src/domain/progression/attribute-xp.ts'",
      "'./attribute-xp.ts'"
    ],
    [
      "'../../backend/src/domain/progression/numerical-rules.ts'",
      "'./numerical-rules.ts'"
    ],
    [
      "'../../backend/src/domain/progression/position-allocation.ts'",
      "'./position-allocation.ts'"
    ]
  ],
  "neutral-maturation-adapter.ts": [
    [
      "'../../backend/src/domain/progression/attribute-xp.ts'",
      "'./attribute-xp.ts'"
    ],
    [
      "'../../backend/src/domain/progression/numerical-rules.ts'",
      "'./numerical-rules.ts'"
    ],
    [
      "'../../backend/src/domain/progression/position-allocation.ts'",
      "'./position-allocation.ts'"
    ]
  ]
};
export const optimizedFiles=Object.freeze(Object.keys(patches));
export const progressionFiles=Object.freeze(['attribute-xp.ts','numerical-rules.ts','position-allocation.ts']);
export function optimize(name,source){
 if(!Object.hasOwn(patches,name))throw Error('Unknown optimized source '+name);
 for(const [old,replacement] of patches[name]){
  if(source.split(old).length!==2)throw Error('Missing/ambiguous OPT anchor: '+name+'/'+old.slice(0,80));
  source=source.replace(old,replacement);
 }
 return source;
}
