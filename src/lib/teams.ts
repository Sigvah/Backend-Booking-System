import { POKEDEX, Species, getSpecies } from "../data";
import { StatKey } from "./natures";

export type StatsTable = Record<StatKey, number>;

export interface TeamMon {
  speciesId: string;
  nickname?: string;
  item: string; // display name, "" = no item
  ability: string;
  nature: string; // nature name, e.g. "Jolly"
  /** Stat Points: 0–32 per stat, 66 total. Champions has no IVs and is
   * always level 50. */
  sp: StatsTable;
  moves: string[];
}

export interface Team {
  id: string;
  name: string;
  mons: TeamMon[];
  updatedAt: number;
}

export const ZERO_SP: StatsTable = { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 };

/** Mainline EVs → Champions Stat Points. At level 50 the first point equals
 * 4 EVs and each further point 8 EVs, so 252 EVs = 32 points exactly. */
export function evToSp(ev: number): number {
  return ev < 4 ? 0 : Math.min(32, Math.floor((ev - 4) / 8) + 1);
}

/** Read an "EVs:" spread. Champions exports put Stat Points there; a spread
 * with any value above 32 or a total above 66 can only be mainline EVs, so
 * it is converted. */
export function spreadToSp(spread: StatsTable): StatsTable {
  const values = Object.values(spread);
  const isStatPoints = values.every((v) => v <= 32) && values.reduce((a, b) => a + b, 0) <= 66;
  if (isStatPoints) return { ...spread };
  const out = { ...ZERO_SP };
  for (const key of Object.keys(out) as StatKey[]) out[key] = evToSp(spread[key]);
  return out;
}

/** Shape of mons saved before the Stat Point switch. */
type LegacyMon = TeamMon & {
  evs?: StatsTable;
  ivs?: StatsTable;
  level?: number;
  teraType?: string;
};

/** Bring a stored mon up to the current shape (older saves used EVs/IVs). */
export function migrateMon(raw: LegacyMon): TeamMon {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { evs, ivs, level, teraType, ...rest } = raw;
  return { ...rest, sp: rest.sp ?? spreadToSp(evs ?? ZERO_SP) };
}

const STORAGE_KEY = "csc:teams";
const OPPONENTS_KEY = "csc:opponents";

export function loadTeams(): Team[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const teams = raw ? (JSON.parse(raw) as Team[]) : [];
    return teams.map((t) => ({ ...t, mons: t.mons.map(migrateMon) }));
  } catch {
    return [];
  }
}

export function saveTeams(teams: Team[]): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(teams));
}

/** A scouted opponent team — just the six species, saved for later study. */
export interface OpponentSet {
  id: string;
  name: string;
  speciesIds: string[];
}

export function loadOpponentSets(): OpponentSet[] {
  try {
    const raw = localStorage.getItem(OPPONENTS_KEY);
    return raw ? (JSON.parse(raw) as OpponentSet[]) : [];
  } catch {
    return [];
  }
}

export function saveOpponentSets(sets: OpponentSet[]): void {
  localStorage.setItem(OPPONENTS_KEY, JSON.stringify(sets));
}

export function newId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

/** A blank set for building a team by hand (no paste needed). */
export function blankMon(speciesId: string): TeamMon {
  const species = getSpecies(speciesId);
  return {
    speciesId,
    item: "",
    ability: species?.abilities[0] ?? "",
    nature: "Serious",
    sp: { ...ZERO_SP },
    moves: [],
  };
}

const byName = new Map<string, Species>();
for (const s of POKEDEX) byName.set(s.name.toLowerCase(), s);
const toID = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const byLooseId = new Map<string, Species>();
for (const s of POKEDEX) byLooseId.set(toID(s.name), s);

export function resolveSpecies(name: string): Species | undefined {
  const trimmed = name.trim();
  return (
    byName.get(trimmed.toLowerCase()) ??
    getSpecies(toID(trimmed)) ??
    byLooseId.get(toID(trimmed))
  );
}

const STAT_LABELS: Record<string, StatKey> = {
  hp: "hp",
  atk: "atk",
  def: "def",
  spa: "spa",
  spd: "spd",
  spe: "spe",
};

function parseStatLine(line: string, fill: number): StatsTable {
  // "252 Atk / 4 SpD / 252 Spe"
  const table: StatsTable = { hp: fill, atk: fill, def: fill, spa: fill, spd: fill, spe: fill };
  for (const part of line.split("/")) {
    const m = part.trim().match(/^(\d+)\s+([A-Za-z]+)$/);
    if (!m) continue;
    const key = STAT_LABELS[m[2].toLowerCase()];
    if (key) table[key] = parseInt(m[1], 10);
  }
  return table;
}

export interface PasteResult {
  mons: TeamMon[];
  errors: string[];
}

/** Parse the standard Showdown team-export text format. */
export function parsePaste(text: string): PasteResult {
  const mons: TeamMon[] = [];
  const errors: string[] = [];
  const blocks = text
    .replace(/\r\n/g, "\n")
    .split(/\n\s*\n/)
    .map((b) => b.trim())
    .filter(Boolean);

  for (const block of blocks) {
    const lines = block.split("\n").map((l) => l.trim()).filter(Boolean);
    if (!lines.length) continue;

    // Header: "Species @ Item", "Nickname (Species) (F) @ Item", etc.
    let header = lines[0];
    let item = "";
    const atIdx = header.indexOf(" @ ");
    if (atIdx !== -1) {
      item = header.slice(atIdx + 3).trim();
      header = header.slice(0, atIdx).trim();
    }
    header = header.replace(/\s*\((M|F)\)\s*$/, "");
    let nickname: string | undefined;
    let speciesName = header;
    const parens = header.match(/^(.*)\(([^()]+)\)\s*$/);
    if (parens && resolveSpecies(parens[2])) {
      nickname = parens[1].trim() || undefined;
      speciesName = parens[2].trim();
    }

    const species = resolveSpecies(speciesName);
    if (!species) {
      errors.push(`Unknown Pokemon: "${speciesName}"`);
      continue;
    }

    const mon: TeamMon = {
      speciesId: species.id,
      nickname,
      item,
      ability: species.abilities[0] ?? "",
      nature: "Serious",
      sp: { ...ZERO_SP },
      moves: [],
    };

    for (const line of lines.slice(1)) {
      if (line.startsWith("- ")) {
        if (mon.moves.length < 4) mon.moves.push(line.slice(2).trim());
      } else if (/^Ability:/i.test(line)) {
        mon.ability = line.replace(/^Ability:/i, "").trim();
      } else if (/^EVs:/i.test(line)) {
        mon.sp = spreadToSp(parseStatLine(line.replace(/^EVs:/i, ""), 0));
      } else if (/Nature\s*$/i.test(line)) {
        mon.nature = line.replace(/Nature\s*$/i, "").trim();
      }
      // Level, IVs and Tera Type don't exist in Champions (always level 50,
      // no IVs, no Tera); Shiny, Happiness etc. are irrelevant — all ignored.
    }

    mons.push(mon);
  }

  if (!mons.length && !errors.length) errors.push("No Pokemon found in the paste.");
  return { mons, errors };
}

/** Serialize back to the standard export format. */
export function serializeTeam(team: Team): string {
  return team.mons
    .map((mon) => {
      const species = getSpecies(mon.speciesId);
      const name = species?.name ?? mon.speciesId;
      const lines: string[] = [];
      lines.push(
        (mon.nickname ? `${mon.nickname} (${name})` : name) +
          (mon.item ? ` @ ${mon.item}` : ""),
      );
      if (mon.ability) lines.push(`Ability: ${mon.ability}`);
      // Showdown's Champions format stores Stat Points under "EVs:".
      const sp = Object.entries(mon.sp)
        .filter(([, v]) => v > 0)
        .map(([k, v]) => `${v} ${statLabel(k as StatKey)}`)
        .join(" / ");
      if (sp) lines.push(`EVs: ${sp}`);
      lines.push(`${mon.nature} Nature`);
      for (const move of mon.moves) {
        if (move.trim()) lines.push(`- ${move}`);
      }
      return lines.join("\n");
    })
    .join("\n\n");
}

function statLabel(key: StatKey): string {
  return { hp: "HP", atk: "Atk", def: "Def", spa: "SpA", spd: "SpD", spe: "Spe" }[key];
}

/** A Reg M-D-legal sample team: every species, item and move exists in
 * Pokemon Champions, items are unique (Item Clause), and each mon uses the
 * full 66 Stat Points. */
export const SAMPLE_PASTE = `Incineroar @ Sitrus Berry
Ability: Intimidate
EVs: 32 HP / 2 Atk / 32 SpD
Careful Nature
- Fake Out
- Flare Blitz
- Darkest Lariat
- Parting Shot

Rillaboom @ Miracle Seed
Ability: Grassy Surge
EVs: 32 HP / 32 Atk / 2 SpD
Adamant Nature
- Fake Out
- Grassy Glide
- Wood Hammer
- U-turn

Garchomp @ Choice Scarf
Ability: Rough Skin
EVs: 32 Atk / 2 Def / 32 Spe
Jolly Nature
- Earthquake
- Dragon Claw
- Rock Slide
- Iron Head

Dragapult @ Choice Specs
Ability: Infiltrator
EVs: 32 SpA / 2 SpD / 32 Spe
Timid Nature
- Shadow Ball
- Draco Meteor
- Thunderbolt
- U-turn

Pelipper @ Focus Sash
Ability: Drizzle
EVs: 2 HP / 32 SpA / 32 Spe
Modest Nature
- Hurricane
- Weather Ball
- Tailwind
- Protect

Farigiraf @ Mental Herb
Ability: Armor Tail
EVs: 32 HP / 2 Def / 32 SpA
Quiet Nature
- Trick Room
- Psychic
- Hyper Voice
- Protect`;
