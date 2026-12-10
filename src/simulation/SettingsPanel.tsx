import { useEffect, useId, useMemo, useState } from "react";
import { CheckLabel } from "../components.tsx";
import {
  bonusKey,
  isPriced,
  listBonuses,
  parsePriceInput,
  searchPriceCandidates,
  setPrice,
  setRate,
  toggleBonus,
  totalBonus,
  useSimSettings,
  type BonusRow,
  type PriceCandidate,
  type SettingsStore,
  type SimScene,
} from "./settings.ts";

const SCENE_TAG: Record<BonusRow["appliesTo"], string> = {
  forge: "强化",
  enchant: "镶嵌",
  both: "强化与镶嵌",
  unknown: "范围未证",
};
const KIND_LABEL = {
  title: "称号",
  effect: "效果",
  diplomacySupport: "外交支持",
  fashionStage: "时尚收集",
  item: "道具",
} as const;

/** 没有名称时只用固定文字加来源 ID，不编造含义。 */
function fallbackLabel(row: BonusRow): string {
  const source = row.source;
  return source.kind === "item"
    ? `${KIND_LABEL.item} ${source.item.id ?? "（已排除）"}`
    : `${KIND_LABEL[source.kind]} ${source.sourceId}`;
}

const percentText = (points: number) => `${Number.isInteger(points) ? points : points.toFixed(2).replace(/0+$/, "")}%`;
const numberText = (value: number) => value.toLocaleString("zh-CN", { maximumFractionDigits: 2 });

/**
 * 未证的加成（外交、人品爆发、补石）：证实前置灰写「—」，不计入合计（epic #68 裁决 3）。
 * 外交单独一行（带设置里的等级，强化是巴尔特、镶嵌是玛丽）；这里是另外两项。
 */
const UNPROVEN_BONUSES: Record<SimScene, readonly string[]> = {
  forge: ["人品爆发", "补石"],
  enchant: ["人品爆发", "补石"],
  awakening: [],
};

export interface SettingsPanelProps {
  /** 当前模拟：加成来源只适用于强化与镶嵌；觉醒没有已证加成。 */
  scene: SimScene;
  /** `successRateBonusSources` 的全部行；组件只列已证且适用于该场景的。 */
  bonusSources: readonly BonusRow[];
  /** 来源名称（称号名、效果名、道具名）；没有就只写类型与 ID。 */
  bonusName?: (row: BonusRow) => string | null | undefined;
  /** 当前模拟用到的材料：键是道具 ID，没填单价显示“未定价”。不传则不画材料单价（单价在试算的材料表里填）。 */
  materials?: readonly PriceCandidate[];
  /** 按名称或 ID 搜索填写单价的道具范围；不传则只能填上面的材料。 */
  searchItems?: readonly PriceCandidate[];
  /** 测试用；默认共用整页那一份本机设置。 */
  store?: SettingsStore;
}

export function SettingsPanel({
  scene,
  bonusSources,
  bonusName,
  materials,
  searchItems = [],
  store,
}: SettingsPanelProps) {
  const { settings, store: active } = useSimSettings(store);
  const bonuses = useMemo(() => listBonuses(bonusSources, scene), [bonusSources, scene]);
  const total = useMemo(
    () => totalBonus(bonusSources, scene, settings.bonuses),
    [bonusSources, scene, settings.bonuses],
  );
  const selected = new Set(settings.bonuses);

  return (
    <section className="sim-settings" aria-label="模拟共用设置">
      <fieldset className="sim-settings-group">
        <legend>成功率加成</legend>
        {scene !== "awakening" && (
          <p className="bonus-diplomacy" data-testid="sim-diplomacy">
            外交 · {scene === "forge" ? "巴尔特" : "玛丽"} Lv{settings.diplomacy[scene === "forge" ? "balt" : "mary"]}
            <span className="bonus-value"> —</span>
          </p>
        )}
        {bonuses.length > 0 && (
          <>
            <ul className="bonus-list">
              {bonuses.map((row) => {
                const key = bonusKey(row);
                const exclusion = row.exclusion;
                return (
                  <li key={key}>
                    <CheckLabel checked={selected.has(key)} onChange={(on) => active.update((s) => toggleBonus(s, key, on))}>
                      <span className="bonus-name">{bonusName?.(row) || fallbackLabel(row)}</span>
                      <span className="bonus-value"> +{percentText(Number(row.addedPercent))}</span>
                      <span className="sim-chip"> {SCENE_TAG[row.appliesTo]}</span>
                    </CheckLabel>
                    {row.statedText && <p className="muted bonus-text">{row.statedText}</p>}
                    {exclusion.state === "stated" && <p className="muted bonus-text">互斥：{exclusion.text}</p>}
                  </li>
                );
              })}
            </ul>
            <p className="bonus-total" aria-live="polite">
              加成合计 +{percentText(total.percentagePoints)}
            </p>
            {total.exclusionNotes.length > 0 && (
              <p className="sim-warning" role="status">
                {total.exclusionNotes.map((note) => note.text).join("；")}
              </p>
            )}
          </>
        )}
        {UNPROVEN_BONUSES[scene].length > 0 && (
          <div className="bonus-disabled" data-testid="bonus-unproven">
            {UNPROVEN_BONUSES[scene].map((label) => (
              <CheckLabel key={label} checked={false} disabled onChange={() => {}}>
                {label} · —
              </CheckLabel>
            ))}
          </div>
        )}
      </fieldset>

      <fieldset className="sim-settings-group">
        <legend>人民币兑 Ely</legend>
        <RateField store={active} />
      </fieldset>

      {materials && (
        <fieldset className="sim-settings-group">
          <legend>材料单价（Ely）</legend>
          <PriceList store={active} materials={materials} searchItems={searchItems} />
        </fieldset>
      )}

      <div className="sim-settings-actions">
        <button type="button" className="button" onClick={() => active.reset()}>
          清空本机设置
        </button>
      </div>
    </section>
  );
}

function RateField({ store }: { store: SettingsStore }) {
  const { settings } = useSimSettings(store);
  const id = useId();
  const stored = settings.elyPerRmb;
  const [draft, setDraft] = useState(stored === null ? "" : String(stored));
  useEffect(() => setDraft(stored === null ? "" : String(stored)), [stored]);
  const parsed = parsePriceInput(draft);
  const invalid = parsed.kind === "invalid" || (parsed.kind === "value" && parsed.value <= 0);
  return (
    <div className="sim-field">
      <label htmlFor={id}>1 元人民币 =</label>
      <input
        id={id}
        inputMode="decimal"
        autoComplete="off"
        placeholder="—"
        value={draft}
        aria-invalid={invalid}
        aria-describedby={`${id}-hint`}
        onChange={(event) => {
          const text = event.target.value;
          setDraft(text);
          const next = parsePriceInput(text);
          if (next.kind === "clear") store.update((s) => setRate(s, null));
          else if (next.kind === "value" && next.value > 0) store.update((s) => setRate(s, next.value));
        }}
      />
      <span>Ely</span>
      <span id={`${id}-hint`} className="muted">
        {invalid ? "请填大于 0 的数字" : stored === null ? "—" : `1 万 Ely ≈ ${numberText(10000 / stored)} 元`}
      </span>
    </div>
  );
}

function PriceList({
  store,
  materials,
  searchItems,
}: {
  store: SettingsStore;
  materials: readonly PriceCandidate[];
  searchItems: readonly PriceCandidate[];
}) {
  const { settings } = useSimSettings(store);
  const [query, setQuery] = useState("");
  const [extra, setExtra] = useState<PriceCandidate[]>([]);
  const searchId = useId();

  const names = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of searchItems) map.set(item.id, item.name);
    for (const item of [...materials, ...extra]) map.set(item.id, item.name);
    return map;
  }, [materials, searchItems, extra]);

  // 当前材料 → 手动添加的 → 其他已填过价的；同一 ID 只出现一次。
  const ids = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const id of [...materials.map((m) => m.id), ...extra.map((m) => m.id), ...Object.keys(settings.prices)]) {
      if (!seen.has(id)) {
        seen.add(id);
        out.push(id);
      }
    }
    return out;
  }, [materials, extra, settings.prices]);

  const results = useMemo(() => searchPriceCandidates(searchItems, query), [searchItems, query]);
  const materialIds = new Set(materials.map((m) => m.id));

  return (
    <>
      {ids.length > 0 && (
        <ul className="price-list">
          {ids.map((id) => (
            <PriceRow
              key={id}
              store={store}
              id={id}
              name={names.get(id)}
              fromSimulation={materialIds.has(id)}
            />
          ))}
        </ul>
      )}
      {searchItems.length > 0 && (
        <div className="sim-search">
          <label htmlFor={searchId}>搜索道具（名称或 ID）</label>
          <input
            id={searchId}
            type="search"
            autoComplete="off"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          {query.trim() !== "" &&
            (results.length === 0 ? (
              <p className="muted">—</p>
            ) : (
              <ul className="search-results">
                {results.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setExtra((current) => (current.some((c) => c.id === item.id) ? current : [...current, item]));
                        setQuery("");
                      }}
                    >
                      {item.name} <span className="muted">#{item.id}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ))}
        </div>
      )}
      <TotalHint store={store} />
    </>
  );
}

function TotalHint({ store }: { store: SettingsStore }) {
  const { settings } = useSimSettings(store);
  const count = Object.keys(settings.prices).length;
  return (
    <p className="muted" aria-live="polite">
      已填 {count} 种材料单价
    </p>
  );
}

function PriceRow({
  store,
  id,
  name,
  fromSimulation,
}: {
  store: SettingsStore;
  id: string;
  name: string | undefined;
  fromSimulation: boolean;
}) {
  const { settings } = useSimSettings(store);
  const inputId = useId();
  const priced = isPriced(settings, id);
  const stored = settings.prices[id];
  const [draft, setDraft] = useState(priced ? String(stored) : "");
  useEffect(() => setDraft(stored === undefined ? "" : String(stored)), [stored]);
  const invalid = parsePriceInput(draft).kind === "invalid";
  return (
    <li className="price-row">
      <label htmlFor={inputId}>
        {name ?? `道具 ${id}`} <span className="muted">#{id}</span>
        {fromSimulation && <span className="sim-chip"> 本次用到</span>}
      </label>
      <input
        id={inputId}
        inputMode="decimal"
        autoComplete="off"
        placeholder="未定价"
        value={draft}
        aria-invalid={invalid}
        onChange={(event) => {
          const text = event.target.value;
          setDraft(text);
          const next = parsePriceInput(text);
          if (next.kind === "clear") store.update((s) => setPrice(s, id, null));
          else if (next.kind === "value") store.update((s) => setPrice(s, id, next.value));
        }}
      />
      <span className="muted price-state" aria-live="polite">
        {invalid ? "请填不小于 0 的数字" : priced ? "Ely" : "未定价"}
      </span>
    </li>
  );
}
