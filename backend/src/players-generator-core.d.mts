// Worker-build declarations for the generated shared pure generator.
export const FIFA_SNAPSHOT: string;
export const ATTRIBUTES: string[];
export const GENERATED_ATTRIBUTE_MAX: 95;
export const COUNTRIES: ReadonlyArray<{code:string;name:string;rank:number;demoLast:ReadonlyArray<string>}>;
export interface TrialCandidate {
 preview_id:string;first_name:string;last_name:string;display_name:string;initial_age:number;
 nationality:string;secondary_nationality:string|null;formationClubId:string;
 birthplace?:{id:number;city:string;region_id:string;region:string;country:string};
 height_cm:number;preferred_foot:string;
 primary_position:string;secondary_positions:string[];attributes:Record<string,number>;
 development_aptitude:number;career_status:string;
}
export interface TrialResult {
 trial_only:boolean;persisted:boolean;ranking_snapshot:string;seed:string;count:number;
 identity_sources:Record<string,string>;candidates:TrialCandidate[];
}
export function generateTrialWithCatalog(options:Record<string,unknown>,pools:unknown):TrialResult;
export function summarize(trial:TrialResult):{
 count:number;seed:string;snapshot:string;distinct_countries:number;secondary_nationalities:number;
 countries:Record<string,number>;positions:Record<string,number>;ages:Record<string,number>;secondary_counts:Record<string,number>
};

export interface OpeningCandidateSlot {clubKey?:string;slotKey?:string;age:number;primaryNationality:string;primaryPosition:string;primarySuitabilityTarget:number;generatorSeed:string}
export function generateOpeningCandidateWithCatalog(slot:OpeningCandidateSlot,pools:unknown):TrialCandidate;

export function calculatePositionSuitability(attributes:Readonly<Record<string,number>>,position:string,goalkeeperSuitability?:'70-30'):number;

export function getPositionAttributeProfile(position:string):{essential:string[];support:string[];additional:string[]};

export function seededRandom(seed:string):()=>number;
export const CONTRARY_ATTRIBUTE_RANGE:readonly [number,number];
export function getContraryAttributes(position:string,secondaries?:readonly string[]):string[];
export function drawContraryAttributes(position:string,secondaries:readonly string[],suitability:number,seed:string):Record<string,number>;
export const ATTRIBUTE_VARIETY:Readonly<{essential:number;support:number;additional:number;other:number}>;
export function applyAttributeVariety(attributes:Readonly<Record<string,number>>,position:string,secondaries:readonly string[],seed:string,overrides?:Readonly<Record<string,unknown>>):Record<string,number>;
