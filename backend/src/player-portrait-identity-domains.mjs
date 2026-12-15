/** Immutable portrait identity domain registry. V1 is historical verification,
 * V2 is for newly allocated permanent identities only. Missing marker means
 * the original V1 snapshot; explicit V1/unknown markers are not serialized.
 */
const domains=Object.freeze({
 1:Object.freeze({v1:'football-architect:portrait-identity:v1',v4:'football-architect:portrait-identity:v4',v41:'football-architect:portrait-identity:v4.1',v42:'football-architect:portrait-identity:v4.2'}),
 2:Object.freeze({v1:'football-conductor:portrait-identity:v1:domain-v2',v4:'football-conductor:portrait-identity:v4:domain-v2',v41:'football-conductor:portrait-identity:v4.1:domain-v2',v42:'football-conductor:portrait-identity:v4.2:domain-v2'})
});
export function portraitDomain(version,algorithm){
 if(version!==1&&version!==2)throw new TypeError('invalid_portrait_identity_version');
 if(!Object.hasOwn(domains[version],algorithm))throw new TypeError('invalid_portrait_identity_algorithm');
 return domains[version][algorithm];
}
export function portraitIdentityMarker(version){
 portraitDomain(version,'v1');
 return version===2?{identity_version:2}:{};
}
export function snapshotIdentityVersion(snapshot){
 if(!Object.hasOwn(snapshot,'identity_version'))return 1;
 if(snapshot.identity_version!==2)throw new TypeError('invalid_portrait_identity_version');
 return 2;
}
export function portraitSnapshotFields(fields,version){
 portraitDomain(version,'v1');
 return [...fields,...(version===2?['identity_version']:[])].sort().join(',');
}
