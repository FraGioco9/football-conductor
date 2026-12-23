export interface KitClub { primaryColor: string; secondaryColor: string }
export interface Kit { pattern: string; primary: string; secondary: string; stripes: number; width: number; sleevesStyle: string | null; sleeves: string; edges: string; hem: boolean; shortsColor: string; shortsPattern: string; shortsSecondary: string; shortsStripes: number; shortsWidth: number; side: boolean; sideColor: string; sideStyle: string; sideWidth: number; shortsHem: boolean; shortsHemColor: string; primaryOpacity: number; secondaryOpacity: number; sleevesOpacity: number; shortsColorOpacity: number; shortsSecondaryOpacity: number; sideColorOpacity: number }
export interface ClubKits { home: Kit; away: Kit; third: Kit | null; goalkeeper: Kit }
export function defaultKits(club: KitClub): ClubKits;
export function storedKits(club: KitClub, kits: unknown): ClubKits | null;
export function validateKits(club: KitClub, kits: unknown): ClubKits | null;
