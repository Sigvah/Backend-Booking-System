import pokedexJson from "./data/pokedex.json";

export interface Species {
  id: string;
  name: string;
  num: number;
  types: string[];
  baseStats: {
    hp: number;
    atk: number;
    def: number;
    spa: number;
    spd: number;
    spe: number;
  };
  abilities: string[];
  sprite: string;
  /** Regulations this species is legal in, e.g. ["M-D"]. */
  regs?: string[];
}

export const POKEDEX = pokedexJson as Species[];

const byId = new Map(POKEDEX.map((s) => [s.id, s]));

export function getSpecies(id: string): Species | undefined {
  return byId.get(id);
}

/** "all" means no filter; anything else is a regulation id like "M-D". */
export type RegulationId = "M-D" | "all";

export const REGULATIONS: { id: RegulationId; label: string }[] = [
  { id: "M-D", label: "Reg M-D" },
  { id: "all", label: "All Pokemon" },
];

export function isLegal(species: Species, reg: RegulationId): boolean {
  return reg === "all" || (species.regs?.includes(reg) ?? false);
}

const normalize = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Name search: prefix matches first, then substring matches.
 * Separator-insensitive, so "urshifu rapid" finds "Urshifu-Rapid-Strike".
 * Only species legal in `reg` are returned. */
export function searchSpecies(query: string, limit = 12, reg: RegulationId = "all"): Species[] {
  const q = normalize(query);
  if (!q) return [];
  const starts: Species[] = [];
  const contains: Species[] = [];
  for (const s of POKEDEX) {
    if (!isLegal(s, reg)) continue;
    const name = normalize(s.name);
    if (name.startsWith(q)) starts.push(s);
    else if (name.includes(q)) contains.push(s);
    if (starts.length >= limit) break;
  }
  return [...starts, ...contains].slice(0, limit);
}

export function spriteUrl(species: Species): string {
  return `https://play.pokemonshowdown.com/sprites/gen5/${species.sprite}.png`;
}

export function spriteFallbackUrl(species: Species): string {
  return `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${species.num}.png`;
}

/** True when Speed is (one of) the highest non-HP base stats — the sensible
 * default for Protosynthesis / Quark Drive's boosted stat. */
export function speedIsHighestBaseStat(species: Species): boolean {
  const { atk, def, spa, spd, spe } = species.baseStats;
  return spe >= Math.max(atk, def, spa, spd);
}
