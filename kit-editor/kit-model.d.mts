export interface KitClub { primaryColor: string; secondaryColor: string }
export interface Kit { pattern: string; primary: string; secondary: string; stripes: number; width: number; sleevesStyle: string | null; sleeves: string; edges: string; hem: boolean; shortsColor: string; side: boolean; sideColor: string }
export interface ClubKits { home: Kit; away: Kit; third: Kit | null; goalkeeper: Kit }
export const KIT_PLAYERS: readonly number[];
export function defaultKits(club: KitClub): ClubKits;
export function validateKits(club: KitClub, kits: unknown): ClubKits | null;
