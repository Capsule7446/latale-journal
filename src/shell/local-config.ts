import { useEffect, useSyncExternalStore } from "react";
import {
  SETTINGS_VERSION,
  isDiplomacyLevel,
  storedPart,
} from "../simulation/settings.ts";
import type { SimSettings, StoredSettings } from "../simulation/settings.ts";

/**
 * 本机配置：外观（主题、密度）＋模拟共用设置（见 `simulation/settings.ts`）。
 * 导出、导入、清空都以这两部分为一份；材料单价不在其中。
 */

export type Theme = "system" | "light" | "dark";
export type Density = "standard" | "compact";
export interface Appearance {
  theme: Theme;
  density: Density;
}

export const THEMES: readonly Theme[] = ["light", "dark", "system"];
export const DENSITIES: readonly Density[] = ["standard", "compact"];
export const THEME_KEY = "journal-theme";
export const DENSITY_KEY = "journal-density";
export const DEFAULT_APPEARANCE: Appearance = { theme: "system", density: "standard" };

export const CONFIG_FORMAT = "latale-journal-config";
export const CONFIG_VERSION = 1;

/* ───────── 外观：外部存储，整页共用一份 ───────── */

function read<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
  try {
    const value = localStorage.getItem(key);
    return allowed.includes(value as T) ? (value as T) : fallback;
  } catch {
    return fallback;
  }
}

let appearance: Appearance | undefined;
const listeners = new Set<() => void>();

function current(): Appearance {
  appearance ??= {
    theme: read(THEME_KEY, THEMES, DEFAULT_APPEARANCE.theme),
    density: read(DENSITY_KEY, DENSITIES, DEFAULT_APPEARANCE.density),
  };
  return appearance;
}

export function setAppearance(change: Partial<Appearance>) {
  appearance = { ...current(), ...change };
  try {
    localStorage.setItem(THEME_KEY, appearance.theme);
    localStorage.setItem(DENSITY_KEY, appearance.density);
  } catch {
    /* 存储不可用：本次页面里照常生效。 */
  }
  listeners.forEach((listener) => listener());
}

export function resetAppearance() {
  appearance = { ...DEFAULT_APPEARANCE };
  try {
    localStorage.removeItem(THEME_KEY);
    localStorage.removeItem(DENSITY_KEY);
  } catch {
    /* 同上。 */
  }
  listeners.forEach((listener) => listener());
}

export function useAppearance(): Appearance {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    current,
    current,
  );
}

/** 外壳挂一次：把主题、密度写到 `<html>` 的 class；跟随系统时监听系统明暗。 */
export function useApplyAppearance() {
  const { theme, density } = useAppearance();
  useEffect(() => {
    const media = matchMedia("(prefers-color-scheme: dark)");
    const apply = () =>
      document.documentElement.classList.toggle(
        "dark",
        theme === "dark" || (theme === "system" && media.matches),
      );
    apply();
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [theme]);
  useEffect(() => {
    document.documentElement.classList.toggle("compact", density === "compact");
  }, [density]);
}

/* ───────── 导出、导入 ───────── */

export interface ConfigFile {
  format: typeof CONFIG_FORMAT;
  version: typeof CONFIG_VERSION;
  appearance: Appearance;
  simulation: StoredSettings;
}

export function serializeConfig(appearanceNow: Appearance, settings: SimSettings): string {
  const file: ConfigFile = {
    format: CONFIG_FORMAT,
    version: CONFIG_VERSION,
    appearance: appearanceNow,
    simulation: storedPart(settings),
  };
  return `${JSON.stringify(file, null, 2)}\n`;
}

export type ParsedConfig =
  | { ok: true; appearance: Appearance; simulation: StoredSettings }
  | { ok: false; error: string };

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * 严格校验导入文件：任何一处不合格就整份拒绝，调用方不动原配置。
 * 不像读本机存储那样“坏字段丢弃、其余保留”——导入是玩家主动操作，要么全收要么报错。
 */
export function parseConfig(text: string): ParsedConfig {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: "文件不是有效的 JSON" };
  }
  if (!isObject(raw) || raw.format !== CONFIG_FORMAT) return { ok: false, error: "不是手札的本机配置文件" };
  if (raw.version !== CONFIG_VERSION) return { ok: false, error: "配置文件版本不支持" };
  const look = raw.appearance;
  if (
    !isObject(look) ||
    !THEMES.includes(look.theme as Theme) ||
    !DENSITIES.includes(look.density as Density)
  )
    return { ok: false, error: "外观设置无效" };
  const sim = raw.simulation;
  if (!isObject(sim) || sim.version !== SETTINGS_VERSION) return { ok: false, error: "模拟设置无效" };
  const { bonuses, diplomacy, fashionValue, elyPerRmb } = sim;
  if (!Array.isArray(bonuses) || !bonuses.every((key) => typeof key === "string"))
    return { ok: false, error: "成功率加成无效" };
  if (!isObject(diplomacy) || !isDiplomacyLevel(diplomacy.balt) || !isDiplomacyLevel(diplomacy.mary))
    return { ok: false, error: "外交等级无效" };
  if (fashionValue !== null && !(typeof fashionValue === "number" && Number.isSafeInteger(fashionValue) && fashionValue >= 0))
    return { ok: false, error: "时尚值无效" };
  if (elyPerRmb !== null && !(typeof elyPerRmb === "number" && Number.isFinite(elyPerRmb) && elyPerRmb > 0))
    return { ok: false, error: "人民币兑 Ely 无效" };
  return {
    ok: true,
    appearance: { theme: look.theme as Theme, density: look.density as Density },
    simulation: {
      version: SETTINGS_VERSION,
      bonuses: [...new Set(bonuses as string[])],
      diplomacy: { balt: diplomacy.balt, mary: diplomacy.mary },
      fashionValue: fashionValue as number | null,
      elyPerRmb: elyPerRmb as number | null,
    },
  };
}
