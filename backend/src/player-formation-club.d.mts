export function isFormationClubId(value:unknown):value is string;
export function selectFormationClub(input:{primaryNationality:string;secondaryNationality?:string|null;selectedClubId?:string|null},rng:()=>number):string;
export function backfillFormationClubs<T extends {nationality:string;secondary_nationality?:string|null;clubKey?:string|null;formationClubId?:string|null}>(players:readonly T[],rng?:()=>number):{players:(T&{formationClubId:string})[];counts:{preserved:number;currentClub:number;random:number;withoutCurrentClub:number}};
