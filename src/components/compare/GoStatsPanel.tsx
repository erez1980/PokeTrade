"use client";
import { useEffect, useId, useRef, useState } from "react";
import {
  IV_STATS,
  LEVELS,
  MAX_IV,
  MIN_CP,
  appraisalStars,
  calcCP,
  clampCp,
  clampIv,
  clampLevel,
  defaultGoStats,
  ivPercent,
  resolveStats,
  statOptions,
  type GoStats,
  type IvStat,
  type StatOption,
} from "@/domain/pogo/cp";
import type { Messages } from "@/domain/i18n/messages";
import type { PokemonSpecies } from "@/domain/catalog/schema";
import { useI18n } from "../providers/I18nProvider";

interface Props {
  species: PokemonSpecies;
  formId: string;
  value: GoStats | null;
  onChange: (v: GoStats | null) => void;
}

/** Human label for a stat set: catalog form name when there is one, otherwise Mega / Primal / token. */
export function statOptionLabel(species: PokemonSpecies, option: StatOption, m: Messages, lang: "he" | "en"): string {
  const catalogForm = species.forms.find((f) => f.id === `${species.key}_${option.key}` || option.forms.includes(f.id));
  if (option.key === "NORMAL") return m.go.normalForm;
  if (catalogForm) return catalogForm.name[lang];
  const mega = /^(?:(.+)_)?(MEGA|PRIMAL)(?:_([XYZ]))?$/.exec(option.key);
  if (mega) return [mega[2] === "PRIMAL" ? m.go.primal : m.go.mega, mega[3]].filter(Boolean).join(" ");
  return option.key.toLowerCase().split("_").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
}

export function Stars({ count, label }: { count: number; label: string }) {
  return (
    <span className={count === 4 ? "text-rose-600" : "text-amber-500"} aria-label={label} title={label}>
      {"★".repeat(Math.min(count, 3))}
      <span className="opacity-40">{"★".repeat(3 - Math.min(count, 3))}</span>
    </span>
  );
}

function IvBar({ stat, value, label, onChange }: { stat: IvStat; value: number; label: string; onChange: (v: number) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const fromPointer = (clientX: number) => {
    const r = ref.current?.getBoundingClientRect();
    if (!r || r.width === 0) return value;
    return clampIv(((clientX - r.left) / r.width) * MAX_IV);
  };
  return (
    <div
      ref={ref}
      className="iv-bar"
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={MAX_IV}
      aria-valuenow={value}
      data-stat={stat}
      onPointerDown={(e) => {
        e.preventDefault();
        e.currentTarget.setPointerCapture?.(e.pointerId);
        e.currentTarget.focus({ preventScroll: true });
        onChange(fromPointer(e.clientX));
      }}
      onPointerMove={(e) => {
        if (e.currentTarget.hasPointerCapture?.(e.pointerId)) onChange(fromPointer(e.clientX));
      }}
      onKeyDown={(e) => {
        const step: Record<string, number> = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 5, PageDown: -5, Home: -MAX_IV, End: MAX_IV };
        const d = step[e.key];
        if (d === undefined) return;
        e.preventDefault();
        onChange(clampIv(value + d));
      }}
    >
      <span className={`iv-bar-fill ${value === MAX_IV ? "is-max" : ""}`} style={{ width: `${(value / MAX_IV) * 100}%` }} />
      <span className="iv-bar-ticks" />
    </div>
  );
}

export function GoStatsPanel({ species, formId, value, onChange }: Props) {
  const { m, lang, fmt } = useI18n();
  const uid = useId();
  const options = statOptions(species.id);
  const stats = value ?? defaultGoStats();
  const base = resolveStats(species.id, formId, stats);
  const maxCp = base ? calcCP(base, stats, stats.level) : null;
  const name = base ? `${species.name[lang]}${base.key !== "NORMAL" ? ` (${statOptionLabel(species, base, m, lang)})` : ""}` : species.name[lang];
  const [cpText, setCpText] = useState(stats.cp === null ? "" : String(stats.cp));
  const [warning, setWarning] = useState("");

  useEffect(() => {
    setCpText(value?.cp == null ? "" : String(value.cp));
  }, [value?.cp]);

  const tooHigh = (v: number, s: GoStats, max: number) =>
    fmt(m.go.tooHigh, { value: v, name, level: s.level, iv: `${s.atk}/${s.def}/${s.sta}`, max });

  // Level, IV or form changed: a CP above the exact formula value gets lowered to it.
  useEffect(() => {
    if (!value || value.cp === null || maxCp === null || value.cp <= maxCp) return;
    setWarning(tooHigh(value.cp, value, maxCp));
    onChange({ ...value, cp: maxCp });
  }, [maxCp, value?.cp]);

  if (!value) {
    return (
      <button type="button" className="btn btn-ghost w-full !justify-between text-sm" onClick={() => onChange(defaultGoStats())} aria-expanded={false}>
        <span>📊 {m.go.open}</span>
        <span className="text-xs font-semibold text-ink-soft">{m.go.title}</span>
      </button>
    );
  }

  const update = (patch: Partial<GoStats>) => {
    setWarning("");
    onChange({ ...value, ...patch });
  };

  const onCpInput = (text: string) => {
    setCpText(text);
    if (text.trim() === "") return update({ cp: null });
    const n = Math.floor(Number(text));
    if (!Number.isFinite(n)) return;
    if (maxCp !== null && n > maxCp) {
      setCpText(String(maxCp));
      setWarning(tooHigh(n, value, maxCp));
      onChange({ ...value, cp: maxCp });
      return;
    }
    if (n >= MIN_CP) update({ cp: n });
  };
  const onCpBlur = () => {
    if (cpText.trim() === "") return;
    const { cp, clamped } = clampCp(Number(cpText), maxCp);
    setCpText(cp === null ? "" : String(cp));
    if (clamped === "low") setWarning(m.go.tooLow);
    if (cp !== value.cp) onChange({ ...value, cp });
  };

  const stars = appraisalStars(value);
  return (
    <section className="space-y-3 rounded-3xl border-2 border-violet-100 bg-violet-50/60 p-3 sm:p-4" aria-label={m.go.title} data-testid="go-stats">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-black text-violet-800">📊 {m.go.title}</h3>
          <p className="text-[11px] text-ink-soft">{m.go.hint}</p>
        </div>
        <button type="button" className="btn btn-ghost !min-h-8 !px-3 !py-1 text-xs" onClick={() => { setWarning(""); onChange(null); }}>
          {m.go.clear}
        </button>
      </div>

      {!base ? (
        <p className="text-sm font-semibold text-amber-800">{m.go.noStats}</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2">
            {options.length > 1 && (
              <div className="col-span-2 sm:col-span-1">
                <label htmlFor={`${uid}-form`} className="mb-1 block text-xs font-bold text-ink-soft">{m.go.species}</label>
                <select id={`${uid}-form`} className="input !min-h-11 !py-1.5" value={base.key} onChange={(e) => update({ statKey: e.target.value })}>
                  {options.map((o) => (
                    <option key={o.key} value={o.key}>{statOptionLabel(species, o, m, lang)}</option>
                  ))}
                </select>
              </div>
            )}
            <div className={options.length > 1 ? "col-span-2 sm:col-span-1" : "col-span-2"}>
              <label htmlFor={`${uid}-level`} className="mb-1 block text-xs font-bold text-ink-soft">{m.go.level}</label>
              <select id={`${uid}-level`} className="input !min-h-11 !py-1.5" value={value.level} onChange={(e) => update({ level: clampLevel(Number(e.target.value)) })}>
                {LEVELS.map((l) => (
                  <option key={l} value={l}>{l}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="rounded-2xl bg-white p-3">
            <p className="mb-2 text-xs font-black">
              {m.go.ivTitle} <span className="font-semibold text-ink-soft">· {m.go.ivHint}</span>
            </p>
            <div className="space-y-2">
              {IV_STATS.map((stat) => (
                <div key={stat} className="grid grid-cols-[3.2rem_2rem_1fr_2rem_1.6rem] items-center gap-1.5">
                  <span className="text-xs font-bold">{m.go[stat]}</span>
                  <button type="button" className="btn btn-ghost h-8 w-8 !min-h-8 !p-0 text-lg" aria-label={`${m.go[stat]} ${m.go.more}`} onClick={() => update({ [stat]: clampIv(value[stat] + 1) })}>+</button>
                  <IvBar stat={stat} value={value[stat]} label={`IV ${m.go[stat]}`} onChange={(v) => update({ [stat]: v })} />
                  <button type="button" className="btn btn-ghost h-8 w-8 !min-h-8 !p-0 text-lg" aria-label={`${m.go[stat]} ${m.go.less}`} onClick={() => update({ [stat]: clampIv(value[stat] - 1) })}>−</button>
                  <b className="text-center tabular-nums" data-iv={stat}>{value[stat]}</b>
                </div>
              ))}
            </div>
            <p className="mt-2 text-sm" data-testid="iv-summary">
              <b className="text-lg tabular-nums">{ivPercent(value)}%</b> <Stars count={stars} label={m.go.stars[stars]} /> {m.go.stars[stars]}{" "}
              <span className="ltr text-xs text-ink-soft">{value.atk}/{value.def}/{value.sta}</span>
            </p>
          </div>

          <div>
            <label htmlFor={`${uid}-cp`} className="mb-1 block text-xs font-bold text-ink-soft">{m.go.cp}</label>
            <input
              id={`${uid}-cp`}
              className="input ltr text-start tabular-nums"
              type="number"
              inputMode="numeric"
              min={MIN_CP}
              max={maxCp ?? undefined}
              step={1}
              placeholder={m.go.cpPlaceholder}
              value={cpText}
              onChange={(e) => onCpInput(e.target.value)}
              onBlur={onCpBlur}
            />
            <p className="mt-1.5 text-xs leading-relaxed" data-testid="max-cp">
              {fmt(m.go.maxCp, { name, level: value.level, max: maxCp ?? "—" })}{" "}
              {maxCp !== null && value.cp !== maxCp && (
                <button type="button" className="btn btn-sun !min-h-7 !px-2.5 !py-0.5 text-xs" onClick={() => update({ cp: maxCp })}>
                  {fmt(m.go.useMax, { max: maxCp })}
                </button>
              )}
            </p>
          </div>
        </>
      )}
      {warning && (
        <p className="rounded-2xl bg-rose-50 px-3 py-2 text-sm font-bold text-rose-700" role="alert">{warning}</p>
      )}
    </section>
  );
}
