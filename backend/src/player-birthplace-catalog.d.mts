export interface BirthplaceCity {readonly id:number;readonly city:string;readonly region_id:string;readonly region:string;readonly country:string;readonly population:number;readonly club_exception:boolean}
export interface BirthplaceBank {readonly code:string;readonly rank:number|null;readonly cities:readonly BirthplaceCity[]}
export const BIRTHPLACE_CATALOG:readonly BirthplaceBank[];
export function resolveClubGeography(countryId:string,clubId:number):Readonly<{sportingCountry:string;country:string;id:number;region_id:string}>;
