import { describe, expect, it } from "vitest";
import { calcAllStats, monEffectiveSpeed, opponentSpeedProfile } from "./analysis";
import { getSpecies, isLegal, searchSpecies } from "../data";
import { SAMPLE_PASTE, TeamMon, evToSp, migrateMon, parsePaste, serializeTeam } from "./teams";
import { getMove } from "./warnings";

describe("parsePaste", () => {
  it("reads a Champions export: the EVs line holds Stat Points", () => {
    const { mons, errors } = parsePaste(`Garchomp @ Choice Scarf
Ability: Rough Skin
EVs: 1 HP / 32 Atk / 32 Spe
Jolly Nature
- Earthquake
- Dragon Claw
- Rock Slide
- Iron Head`);
    expect(errors).toEqual([]);
    const mon = mons[0];
    expect(mon.speciesId).toBe("garchomp");
    expect(mon.item).toBe("Choice Scarf");
    expect(mon.ability).toBe("Rough Skin");
    expect(mon.nature).toBe("Jolly");
    expect(mon.sp).toEqual({ hp: 1, atk: 32, def: 0, spa: 0, spd: 0, spe: 32 });
    expect(mon.moves).toHaveLength(4);
  });

  it("converts a mainline paste's EVs to Stat Points and ignores Level/IVs/Tera", () => {
    const { mons } = parsePaste(`Garchomp @ Choice Scarf
Ability: Rough Skin
Level: 50
Tera Type: Steel
EVs: 4 HP / 252 Atk / 252 Spe
Jolly Nature
IVs: 0 SpA
- Earthquake`);
    expect(mons[0].sp).toEqual({ hp: 1, atk: 32, def: 0, spa: 0, spd: 0, spe: 32 });
    expect(Object.keys(mons[0])).not.toContain("teraType");
  });

  it("handles nicknames, genders and multi-word species", () => {
    const { mons, errors } = parsePaste(`Chompy (Garchomp) (F) @ Life Orb
Ability: Rough Skin
- Earthquake

Iron Hands @ Assault Vest
Ability: Quark Drive
- Drain Punch`);
    expect(errors).toEqual([]);
    expect(mons.map((m) => m.speciesId)).toEqual(["garchomp", "ironhands"]);
    expect(mons[0].nickname).toBe("Chompy");
  });

  it("reports unknown species instead of crashing", () => {
    const { mons, errors } = parsePaste("Fakemon @ Leftovers\n- Tackle");
    expect(mons).toHaveLength(0);
    expect(errors[0]).toContain("Fakemon");
  });

  it("round-trips through serializeTeam", () => {
    const { mons } = parsePaste(SAMPLE_PASTE);
    expect(mons).toHaveLength(6);
    const text = serializeTeam({ id: "t", name: "T", mons, updatedAt: 0 });
    const reparsed = parsePaste(text);
    expect(reparsed.errors).toEqual([]);
    expect(reparsed.mons).toEqual(mons);
  });
});

describe("Stat Point conversion", () => {
  it("maps level-50 EVs to points: first point 4 EVs, then 8 each", () => {
    expect(evToSp(0)).toBe(0);
    expect(evToSp(3)).toBe(0);
    expect(evToSp(4)).toBe(1);
    expect(evToSp(12)).toBe(2);
    expect(evToSp(252)).toBe(32);
  });

  it("migrates teams saved before the switch (EVs/IVs/level)", () => {
    const legacy = {
      speciesId: "garchomp",
      item: "Choice Scarf",
      ability: "Rough Skin",
      nature: "Jolly",
      moves: ["Earthquake"],
      level: 50,
      evs: { hp: 4, atk: 252, def: 0, spa: 0, spd: 0, spe: 252 },
      ivs: { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 },
    } as unknown as TeamMon;
    const mon = migrateMon(legacy);
    expect(mon.sp).toEqual({ hp: 1, atk: 32, def: 0, spa: 0, spd: 0, spe: 32 });
    expect(Object.keys(mon)).not.toContain("evs");
    expect(Object.keys(mon)).not.toContain("level");
  });
});

describe("analysis (Champions formula)", () => {
  it("computes full stats: max-speed Jolly Garchomp", () => {
    const { mons } = parsePaste(`Garchomp @ Choice Scarf
Ability: Rough Skin
EVs: 1 HP / 32 Atk / 32 Spe
Jolly Nature
- Earthquake`);
    const stats = calcAllStats(mons[0], getSpecies("garchomp")!);
    expect(stats.spe).toBe(169); // (102 + 32 + 20) × 1.1
    expect(stats.atk).toBe(182); // 130 + 32 + 20, neutral for Jolly
    expect(stats.hp).toBe(184); // 108 + 1 + 75
  });

  it("includes the mon's own item in its effective speed", () => {
    const { mons } = parsePaste(`Garchomp @ Choice Scarf
Ability: Rough Skin
EVs: 32 Spe
Jolly Nature
- Earthquake`);
    expect(monEffectiveSpeed(mons[0], getSpecies("garchomp")!)).toBe(253);
  });

  it("profiles opponent speed ranges", () => {
    const p = opponentSpeedProfile(getSpecies("dragapult")!);
    expect(p.min).toBe(162); // 142 + 0 + 20
    expect(p.max).toBe(213);
    expect(p.scarfMax).toBe(319); // 213 × 1.5 = 319.5 → rounds half down
    expect(p.trueMin).toBe(145); // 162 × 0.9 — no IVs, so this is the floor
  });

  it("puts the Trick Room floor at 0 points + minus nature, not 0 IVs", () => {
    const p = opponentSpeedProfile(getSpecies("torkoal")!);
    expect(p.min).toBe(40);
    expect(p.trueMin).toBe(36); // 40 × 0.9
  });

  it("flags weather speed abilities on opponents", () => {
    const p = opponentSpeedProfile(getSpecies("basculegion")!);
    expect(p.doublingAbilities.join()).toContain("Swift Swim");
  });
});

describe("Regulation M-D", () => {
  it("knows which Pokemon are in Champions", () => {
    expect(isLegal(getSpecies("farigiraf")!, "M-D")).toBe(true);
    expect(isLegal(getSpecies("incineroar")!, "M-D")).toBe(true);
    expect(isLegal(getSpecies("fluttermane")!, "M-D")).toBe(false);
    expect(isLegal(getSpecies("fluttermane")!, "all")).toBe(true);
  });

  it("filters search results", () => {
    expect(searchSpecies("flutter", 12, "M-D")).toHaveLength(0);
    expect(searchSpecies("flutter", 12, "all").map((s) => s.id)).toContain("fluttermane");
  });

  it("ships a sample team that is legal in Reg M-D", () => {
    const { mons, errors } = parsePaste(SAMPLE_PASTE);
    expect(errors).toEqual([]);
    expect(new Set(mons.map((m) => m.item)).size).toBe(mons.length); // Item Clause
    for (const mon of mons) {
      expect(isLegal(getSpecies(mon.speciesId)!, "M-D")).toBe(true);
      const points = Object.values(mon.sp);
      expect(Math.max(...points)).toBeLessThanOrEqual(32);
      expect(points.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(66);
      for (const move of mon.moves) expect(getMove(move)).toBeDefined();
    }
  });
});
