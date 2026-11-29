/**
 * Builds src/domain/pogo/stats.json: Pokémon GO base stats (per species/form, incl. Mega/Primal)
 * and the CP multiplier table, used for the CP / IV calculator in the comparison screen.
 *
 *   npx tsx scripts/pipeline/build-pogo-stats.ts
 *
 * Source: PokeMiners game master (https://github.com/PokeMiners/game_masters, latest/latest.json).
 * The output is committed, so the static site works offline and builds never need the network.
 */
import { writeFileSync } from "node:fs";

const GM_URL = "https://raw.githubusercontent.com/PokeMiners/game_masters/master/latest/latest.json";
const OUT = "src/domain/pogo/stats.json";
/** Level 51 is reachable with the Best Buddy boost. */
const MAX_LEVEL = 51;

type Json = any; // raw game master JSON, validated field-by-field below

interface StatOption {
  /** "NORMAL" for the default form, otherwise the form token ("ALOLA", "A", "ORIGIN") or temp evolution ("MEGA_X"). */
  key: string;
  /** Full catalog/game-master form ids that use these stats (empty for NORMAL, which is the fallback). */
  forms: string[];
  atk: number;
  def: number;
  sta: number;
}

async function main() {
  const res = await fetch(GM_URL, { headers: { "User-Agent": "poketrade-data-pipeline" } });
  if (!res.ok) throw new Error(`game master download failed: HTTP ${res.status}`);
  const gm: Json[] = await res.json();

  const whole: number[] = gm.find((e) => e.templateId === "PLAYER_LEVEL_SETTINGS")?.data?.playerLevel?.cpMultiplier;
  if (!Array.isArray(whole) || whole.length < MAX_LEVEL) throw new Error("cpMultiplier table missing");
  const cpm: number[] = [];
  for (let lvl = 1; lvl <= MAX_LEVEL; lvl++) {
    const a = whole[lvl - 1]!;
    cpm.push(a);
    if (lvl < MAX_LEVEL) {
      const b = whole[lvl]!;
      cpm.push(Math.sqrt((a * a + b * b) / 2)); // official half-level formula
    }
  }

  const species: Record<string, StatOption[]> = {};
  for (const e of gm) {
    const s = e.data?.pokemonSettings;
    const m = /^V(\d{4})_POKEMON_/.exec(e.templateId ?? "");
    if (!s || !m || !s.stats?.baseAttack) continue;
    const dex = Number(m[1]);
    const pid: string = s.pokemonId;
    const formId: string = s.form ? String(s.form) : `${pid}_NORMAL`;
    const token = formId.startsWith(`${pid}_`) ? formId.slice(pid.length + 1) : formId;
    const entries: { key: string; formId: string | null; st: Json }[] = [{ key: token, formId, st: s.stats }];
    for (const t of s.tempEvoOverrides ?? []) {
      if (t?.stats?.baseAttack && t.tempEvoId) {
        const evo = String(t.tempEvoId).replace("TEMP_EVOLUTION_", "");
        entries.push({ key: token === "NORMAL" ? evo : `${token}_${evo}`, formId: null, st: t.stats });
      }
    }
    const list = (species[dex] ??= []);
    for (const { key, formId: fid, st } of entries) {
      const stats = { atk: st.baseAttack, def: st.baseDefense, sta: st.baseStamina };
      const same = list.find((o) => o.atk === stats.atk && o.def === stats.def && o.sta === stats.sta);
      if (same) {
        // A plain (non-costume) entry wins the key; costume duplicates add nothing.
        if (key === "NORMAL" && same.key !== "NORMAL") { same.forms.push(`${pid}_${same.key}`); same.key = "NORMAL"; }
        else if (fid && same.key !== "NORMAL" && !/_C_|\d{4}/.test(fid)) same.forms.push(fid);
        continue;
      }
      list.push({ key, forms: key === "NORMAL" || !fid ? [] : [fid], ...stats });
    }
  }
  for (const list of Object.values(species)) {
    // Make sure every species has a NORMAL fallback (first form wins when the game has no plain one).
    if (!list.some((o) => o.key === "NORMAL")) list[0]!.key = "NORMAL";
    list.sort((a, b) => (a.key === "NORMAL" ? -1 : b.key === "NORMAL" ? 1 : a.key.localeCompare(b.key)));
    for (const o of list) o.forms = [...new Set(o.forms)].sort();
  }
  const out = {
    source: { name: "PokeMiners game master", url: GM_URL, retrievedAt: new Date().toISOString().slice(0, 10) },
    minLevel: 1,
    maxLevel: MAX_LEVEL,
    cpm: cpm.map((x) => Number(x.toFixed(10))),
    species,
  };
  writeFileSync(OUT, JSON.stringify(out) + "\n");
  console.log(`wrote ${OUT}: ${Object.keys(species).length} species, ${cpm.length} levels`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
