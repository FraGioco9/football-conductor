import type {FamilyV42Player,FamilyV42Snapshot} from './player-portrait-family-v42.mjs';
import type {AppearanceTraitRow} from './player-portrait-v43.mjs';
export const V44_SCHEMA_VERSION:'player-portraits-v7';
export const V44_PROMPT_VERSION:'player-portrait-v4.4';
export const V44_IDENTITY_VERSION:4;
export const V44_SEED_DOMAIN:string;
export const V44_ORIGIN_WEIGHTS:Readonly<Record<string,Record<string,number[]>>>;
export interface V44Snapshot extends Omit<FamilyV42Snapshot,'identity_version'|'schema_version'|'prompt_version'> {
 readonly identity_version:4;
 readonly schema_version:typeof V44_SCHEMA_VERSION;
 readonly prompt_version:typeof V44_PROMPT_VERSION;
}
export function originWeightedRows(base:Pick<FamilyV42Snapshot,'nationality'|'secondary_nationality'|'family_background'>):Record<string,AppearanceTraitRow[]>;
export function buildV44PortraitSnapshotForPlayer(player:FamilyV42Player):Promise<V44Snapshot>;
export function validateV44PortraitSnapshot(snapshot:unknown):Promise<V44Snapshot>;
export function renderV44PortraitPromptFromSnapshot(snapshot:unknown):Promise<string>;
export function renderVersionedAppearancePrompt(snapshot:unknown):Promise<string>;
export function familyBackground(snapshot:Pick<FamilyV42Snapshot,'nationality'|'secondary_nationality'|'family_background'>):string;
