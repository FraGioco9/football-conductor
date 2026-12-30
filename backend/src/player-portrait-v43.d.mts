import type {FamilyV42Player,FamilyV42Snapshot} from './player-portrait-family-v42.mjs';
export const V43_SCHEMA_VERSION:'player-portraits-v6';
export const V43_PROMPT_VERSION:'player-portrait-v4.3';
export const V43_IDENTITY_VERSION:3;
export const V43_SEED_DOMAIN:string;
export interface V43Snapshot extends Omit<FamilyV42Snapshot,'identity_version'|'schema_version'|'prompt_version'> {
 readonly identity_version:3;
 readonly schema_version:typeof V43_SCHEMA_VERSION;
 readonly prompt_version:typeof V43_PROMPT_VERSION;
}
export function buildV43PortraitSnapshotForPlayer(player:FamilyV42Player):Promise<V43Snapshot>;
export function validateV43PortraitSnapshot(snapshot:unknown):Promise<V43Snapshot>;
export function renderV43PortraitPromptFromSnapshot(snapshot:unknown):Promise<string>;
export function renderVersionedAppearancePrompt(snapshot:unknown):Promise<string>;

export interface AppearanceTraitRow {readonly 0:string;readonly 1:number;readonly 2?:string}
export function defineAppearanceRevision<S>(revision:{
 label:string;schemaVersion:string;promptVersion:string;identityVersion:number;seedDomain:string;
 weightedRows(base:FamilyV42Snapshot):Partial<Record<string,readonly AppearanceTraitRow[]>>;
 opening(snapshot:S):string;
}):Readonly<{build(player:FamilyV42Player):Promise<S>;validate(snapshot:unknown):Promise<S>;render(snapshot:unknown):Promise<string>}>;
/** Frozen visible details grouped as in the prompts; V4.2, V4.3 and V4.4 snapshots share these keys. */
export function appearanceFeatures(snapshot:unknown):Readonly<Record<'face'|'eyesAndBrows'|'nose'|'mouth'|'skin'|'facialHair'|'hair'|'physique',string>>;
