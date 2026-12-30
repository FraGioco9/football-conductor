export interface KitClub { primaryColor: string; secondaryColor: string; countryId?: string; clubId?: number; clubKey?: string }
export interface Kit { manufacturer: string | null; sponsor: string; sponsorColor: string; sponsorPatch: boolean; sponsorPatchColor: string; pattern: string; mirror: boolean; primary: string; secondary: string; stripes: number; width: number; sleevesStyle: string | null; sleeves: string; edges: string; hem: boolean; shortsEdge: boolean; shortsEdgeColor: string; shortsColor: string; shortsPattern: string; shortsSecondary: string; shortsStripes: number; shortsWidth: number; side: boolean; sideColor: string; sideStyle: string; sideWidth: number; primaryOpacity: number; secondaryOpacity: number; sleevesOpacity: number; shortsColorOpacity: number; shortsSecondaryOpacity: number; sideColorOpacity: number }
export interface ClubKits { home: Kit; away: Kit; third: Kit | null; goalkeeper: Kit }
export function defaultManufacturer(club: KitClub): string;
export function defaultKits(club: KitClub): ClubKits;
export function reviewKits(club: KitClub): ClubKits;
export function hasMirror(pattern: string): boolean;
/** The kit as the shared renderer reads it. */
export function toRender(kit: Kit): Record<string, unknown>;
export function storedKits(club: KitClub, kits: unknown): ClubKits | null;
export function validateKits(club: KitClub, kits: unknown): ClubKits | null;
