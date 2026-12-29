/** Public read-only Players query contract shared with the DEV bridge. */
export interface PublicPlayerAttributeRange {key:string;min?:number;max?:number}
export interface PublicPlayerFilters {
 contractSummary?:boolean;
 sort?:string;
 order?:'asc'|'desc';
 name?:string;
 attributes?:PublicPlayerAttributeRange[];
 nationality?:string[];
 nationalityScope?:'any';
 position?:string[];
 positionScope?:'any';
 club?:string[];
 clubCountry?:string[];
 contractStatus?:'under_contract'|'free_agent';
 expiresMin?:number;
 expiresMax?:number;
 salaryMin?:number;
 salaryMax?:number;
 ageMin?:number;
 ageMax?:number;
 heightMin?:number;
 heightMax?:number;
 valueMin?:number;
 valueMax?:number;
 foot?:'left'|'right'|'both';
}
export interface PublicPlayerQuery {page:number;filters:PublicPlayerFilters}
export function parsePublicPlayerQuery(raw?:string):PublicPlayerQuery;
export function isAllowedPublicPlayersPath(raw:unknown):boolean;
