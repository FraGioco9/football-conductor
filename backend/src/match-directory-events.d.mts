import type {LineupMatchResultV1} from './temporary-lineup-v1.mjs';
export type DirectoryEvent =
 | {type:'goal';minute:number;name:string|null;playerId:number;penalty:boolean|null;ownGoal:boolean|null}
 | {type:'red';minute:number;name:string|null;playerId:number;reason:'direct'|'second_yellow'};
export interface DirectoryEventSide {goalsRecorded:boolean;redCardsRecorded:boolean;events:DirectoryEvent[]}
export type DirectoryEventSummary=Record<'home'|'away',DirectoryEventSide>;
export function projectDirectoryEvents(result:LineupMatchResultV1):DirectoryEventSummary;
