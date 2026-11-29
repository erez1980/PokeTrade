import { z } from "zod";
import raw from "./stats.json";

/**
 * Pokémon GO CP / IV calculator.
 * Base stats + CP multipliers come from the PokeMiners game master (scripts/pipeline/build-pogo-stats.ts).
 * CP = floor((BaseAtk+IVAtk) · √(BaseDef+IVDef) · √(BaseSta+IVSta) · CPM(level)² / 10), never below 10.
 */
export interface StatOption {
  key: string;
  forms: string[];
  atk: number;
  def: number;
  sta: number;
}
interface StatsFile {
  minLevel: number;
  maxLevel: number;
  cpm: number[];
  species: Record<string, StatOption[]>;
}
const data = raw as StatsFile;

export const MIN_LEVEL = data.minLevel;
export const MAX_LEVEL = data.maxLevel;
export const MIN_CP = 10;
export const MAX_IV = 15;
export const LEVELS: number[] = Array.from({ length: (MAX_LEVEL - MIN_LEVEL) * 2 + 1 }, (_, i) => MIN_LEVEL + i / 2);
export const DEFAULT_LEVEL = 20;

/** CP / IV values the player entered for one compared Pokémon. statKey null = follow the selected form. */
export const GoStats = z.object({
  statKey: z.string().regex(/^[A-Z0-9_]+$/).max(40).nullable().default(null),
  level: z.number().min(MIN_LEVEL).max(MAX_LEVEL).default(DEFAULT_LEVEL),
  atk: z.number().int().min(0).max(MAX_IV).default(0),
  def: z.number().int().min(0).max(MAX_IV).default(0),
  sta: z.number().int().min(0).max(MAX_IV).default(0),
  cp: z.number().int().min(MIN_CP).max(99999).nullable().default(null),
});
export type GoStats = z.infer<typeof GoStats>;
export type IvStat = "atk" | "def" | "sta";
export const IV_STATS: IvStat[] = ["atk", "def", "sta"];

export function defaultGoStats(): GoStats {
  return { statKey: null, level: DEFAULT_LEVEL, atk: 0, def: 0, sta: 0, cp: null };
}

export const clampIv = (v: number) => Math.min(MAX_IV, Math.max(0, Math.round(Number(v)) || 0));
export function clampLevel(level: number): number {
  const v = Math.round(Number(level) * 2) / 2;
  if (!Number.isFinite(v)) return DEFAULT_LEVEL;
  return Math.min(MAX_LEVEL, Math.max(MIN_LEVEL, v));
}
export const cpmFor = (level: number): number => data.cpm[Math.round((clampLevel(level) - MIN_LEVEL) * 2)]!;

/** All distinct stat sets for a species (default form first, then regional/special forms and Mega/Primal). */
export function statOptions(speciesId: number): StatOption[] {
  return data.species[String(speciesId)] ?? [];
}

/** The stat set that matches a catalog form id; costumes and unknown forms fall back to the default form. */
export function autoStatKey(speciesId: number, formId: string): string | null {
  const options = statOptions(speciesId);
  if (!options.length) return null;
  return (options.find((o) => o.forms.includes(formId)) ?? options[0]!).key;
}

export function resolveStats(speciesId: number, formId: string, stats: Pick<GoStats, "statKey">): StatOption | null {
  const options = statOptions(speciesId);
  const key = stats.statKey && options.some((o) => o.key === stats.statKey) ? stats.statKey : autoStatKey(speciesId, formId);
  return options.find((o) => o.key === key) ?? null;
}

export function calcCP(base: Pick<StatOption, "atk" | "def" | "sta">, iv: Pick<GoStats, IvStat>, level: number): number {
  const m = cpmFor(level);
  const raw = ((base.atk + clampIv(iv.atk)) * Math.sqrt(base.def + clampIv(iv.def)) * Math.sqrt(base.sta + clampIv(iv.sta)) * m * m) / 10;
  return Math.max(MIN_CP, Math.floor(raw));
}

export const ivTotal = (iv: Pick<GoStats, IvStat>) => clampIv(iv.atk) + clampIv(iv.def) + clampIv(iv.sta);
export const ivPercent = (iv: Pick<GoStats, IvStat>) => Math.round((ivTotal(iv) / 45) * 1000) / 10;

/** Star rating with the same thresholds as the in-game appraisal (IV total out of 45). 4 = perfect. */
export function appraisalStars(iv: Pick<GoStats, IvStat>): 0 | 1 | 2 | 3 | 4 {
  const t = ivTotal(iv);
  if (t === 45) return 4;
  if (t >= 37) return 3;
  if (t >= 30) return 2;
  if (t >= 23) return 1;
  return 0;
}

/**
 * Applies the CP cap: with species, level and IVs fixed, the game's CP is exactly calcCP().
 * Returns the (possibly lowered/raised) CP and whether it had to change.
 */
export function clampCp(cp: number | null, maxCp: number | null): { cp: number | null; clamped: "high" | "low" | null } {
  if (cp === null || !Number.isFinite(cp)) return { cp: null, clamped: null };
  const v = Math.floor(cp);
  if (maxCp !== null && v > maxCp) return { cp: maxCp, clamped: "high" };
  if (v < MIN_CP) return { cp: MIN_CP, clamped: "low" };
  return { cp: v, clamped: null };
}

/** Compact URL form: "<statKey|auto>~<level>~<atk>~<def>~<sta>~<cp|>". */
export function encodeGoStats(s: GoStats): string {
  return [s.statKey ?? "auto", s.level, s.atk, s.def, s.sta, s.cp ?? ""].join("~");
}
export function decodeGoStats(text: string | null): GoStats | null {
  if (!text) return null;
  const p = text.split("~");
  if (p.length !== 6) return null;
  const [key, level, atk, def, sta, cp] = p as [string, string, string, string, string, string];
  const parsed = GoStats.safeParse({
    statKey: key === "auto" ? null : key,
    level: clampLevel(Number(level)),
    atk: Number(atk),
    def: Number(def),
    sta: Number(sta),
    cp: cp === "" ? null : Number(cp),
  });
  return parsed.success ? parsed.data : null;
}
