import { describe, expect, it } from "vitest";
import {
  LEVELS,
  appraisalStars,
  autoStatKey,
  calcCP,
  clampCp,
  decodeGoStats,
  defaultGoStats,
  encodeGoStats,
  ivPercent,
  resolveStats,
  statOptions,
} from "@/domain/pogo/cp";
import { GoStats } from "@/domain/pogo/cp";
import { UserPokemonInstance } from "@/lib/storage/schema";
import { defaultVariant } from "@/domain/catalog/variant";

const hundo = { atk: 15, def: 15, sta: 15 };
const zero = { atk: 0, def: 0, sta: 0 };
const base = (id: number, form = "NORMAL") => statOptions(id).find((o) => o.key === form)!;

describe("Pokémon GO CP formula", () => {
  it("matches known in-game values", () => {
    expect(calcCP(base(150), hundo, 40)).toBe(4178);
    expect(calcCP(base(150), hundo, 50)).toBe(4724);
    expect(calcCP(base(150), hundo, 51)).toBe(4780);
    expect(calcCP(base(6), hundo, 40)).toBe(2889);
    expect(calcCP(base(6), hundo, 50)).toBe(3266);
    expect(calcCP(base(149), hundo, 40)).toBe(3792);
    expect(calcCP(base(25), hundo, 40)).toBe(938);
    expect(calcCP(base(1), hundo, 20)).toBe(637);
  });
  it("never goes below 10 CP", () => {
    expect(calcCP(base(129), zero, 1)).toBe(10);
  });
  it("supports levels 1–51 including half levels", () => {
    expect(LEVELS[0]).toBe(1);
    expect(LEVELS.at(-1)).toBe(51);
    expect(LEVELS).toContain(40.5);
    expect(LEVELS).toHaveLength(101);
    expect(calcCP(base(150), hundo, 40.5)).toBeGreaterThan(4178);
    expect(calcCP(base(150), hundo, 40.5)).toBeLessThan(calcCP(base(150), hundo, 41));
  });
});

describe("forms", () => {
  it("maps catalog form ids to their own stats and falls back to the default form", () => {
    expect(autoStatKey(150, "MEWTWO_A")).toBe("A");
    expect(autoStatKey(150, "MEWTWO_C_ONE_YEAR_ANNIVERSARY")).toBe("NORMAL");
    expect(autoStatKey(122, "MR_MIME_GALARIAN")).toBe("GALARIAN");
    expect(autoStatKey(386, "DEOXYS_ATTACK")).toBe("ATTACK");
    expect(statOptions(6).map((o) => o.key)).toEqual(["NORMAL", "MEGA_X", "MEGA_Y"]);
  });
  it("uses a manual pick over the form, and ignores unknown picks", () => {
    expect(resolveStats(150, "MEWTWO_NORMAL", { statKey: "MEGA_Y" })!.atk).toBe(413);
    expect(resolveStats(150, "MEWTWO_A", { statKey: null })!.key).toBe("A");
    expect(resolveStats(150, "MEWTWO_NORMAL", { statKey: "NOPE" })!.key).toBe("NORMAL");
  });
});

describe("IV and CP cap", () => {
  it("computes IV percent and appraisal stars like the game", () => {
    expect(ivPercent(hundo)).toBe(100);
    expect(ivPercent(zero)).toBe(0);
    expect(appraisalStars(hundo)).toBe(4);
    expect(appraisalStars({ atk: 15, def: 15, sta: 14 })).toBe(3);
    expect(appraisalStars({ atk: 10, def: 10, sta: 10 })).toBe(2);
    expect(appraisalStars({ atk: 8, def: 8, sta: 7 })).toBe(1);
    expect(appraisalStars({ atk: 0, def: 0, sta: 0 })).toBe(0);
  });
  it("clamps CP to the formula value and to the 10 CP floor", () => {
    expect(clampCp(5000, 4178)).toEqual({ cp: 4178, clamped: "high" });
    expect(clampCp(4178, 4178)).toEqual({ cp: 4178, clamped: null });
    expect(clampCp(3, 4178)).toEqual({ cp: 10, clamped: "low" });
    expect(clampCp(null, 4178)).toEqual({ cp: null, clamped: null });
  });
});

describe("persistence", () => {
  it("round-trips through the URL format", () => {
    const s: GoStats = { statKey: "A", level: 40.5, atk: 0, def: 15, sta: 7, cp: 2500 };
    expect(decodeGoStats(encodeGoStats(s))).toEqual(s);
    expect(decodeGoStats(encodeGoStats(defaultGoStats()))).toEqual(defaultGoStats());
    expect(decodeGoStats("garbage")).toBeNull();
    expect(decodeGoStats("auto~20~16~0~0~")).toBeNull();
  });
  it("keeps old collection records valid and accepts new ones with CP / IV", () => {
    const old = { id: "x", variant: defaultVariant(150, "MEWTWO_NORMAL"), quantity: 1, favorite: false, alreadyTraded: false, createdAt: "2026-01-01", updatedAt: "2026-01-01" };
    expect(UserPokemonInstance.safeParse(old).success).toBe(true);
    const withStats = { ...old, goStats: { statKey: null, level: 40, atk: 15, def: 15, sta: 15, cp: 4178 } };
    expect(UserPokemonInstance.parse(withStats).goStats?.cp).toBe(4178);
    expect(UserPokemonInstance.safeParse({ ...old, goStats: { ...withStats.goStats, atk: 16 } }).success).toBe(false);
  });
});
