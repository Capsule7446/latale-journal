import { useMemo } from "react";
import type { ReactNode } from "react";
import type { Manifest } from "../../contracts/items-v1/types.d.ts";
import { useAllRuleRows, useRuleRowsByIds } from "../tabs/shared/rule-data";
import { SimField, SimSegmented, SimSelect } from "./SimParts";
import {
  DIPLOMACY_LEVELS,
  bonusKey,
  bonusOptions,
  chooseBonus,
  hundredths,
  listBonuses,
  setDiplomacy,
  totalBonus,
  useSimSettings,
} from "./settings.ts";
import type { BonusRow, BonusTotal } from "./settings.ts";

/* ---------------------------------------------------------------------------------------------
 * 「成功率」卡里的加成项（原型 e3SF1／P65FsS）：称号、妙药、神药按名称下拉，外交按等级分段，
 * 「其他 %」自填，最后是加成合计。不露出内部编号；没有名称的来源不进下拉。
 * 外交各级加成资料未证（#68 裁决 3），只记等级、不计入合计。
 * ------------------------------------------------------------------------------------------- */

export type BonusGroupKey = "title" | "enchantTonic" | "enchantElixir" | "other";
const GROUP_LABEL: Record<BonusGroupKey, string> = {
  title: "称号",
  enchantTonic: "妙药",
  enchantElixir: "神药",
  other: "其他",
};

function groupOf(row: BonusRow): BonusGroupKey {
  if (row.source.kind === "title") return "title";
  const group = row.exclusiveGroup.value;
  return group === "enchantTonic" || group === "enchantElixir" ? group : "other";
}

/** 下拉里的一项：同一互斥组里同增益（合并效果与加成都相同）的道具合成一项，`keys` 是全部成员的键。 */
export type SimBonusOption = { key: string; keys: string[]; name: string; percent: number; row: BonusRow };

export interface BonusModel {
  rows: readonly BonusRow[];
  /** 当前场景可选的来源，按组分好；每组按加成从小到大、名称排序。 */
  groups: Record<BonusGroupKey, SimBonusOption[]>;
  total: BonusTotal;
}

/** 读加成来源与名称，并按设置里的勾选算合计。`scene` 只有强化与镶嵌。 */
export function useBonusModel(scene: "forge" | "enchant", manifest: Manifest | undefined): BonusModel {
  const { settings } = useSimSettings();
  const sources = useAllRuleRows("successRateBonusSources", manifest);
  const rows = useMemo<readonly BonusRow[]>(() => (sources.status === "ready" ? sources.value : []), [sources]);
  const listed = useMemo(() => listBonuses(rows, scene), [rows, scene]);
  const titleIds = useMemo(
    () => [...new Set(listed.flatMap((row) => (row.source.kind === "title" ? [row.source.sourceId] : [])))],
    [listed],
  );
  const itemIds = useMemo(
    () => [...new Set(listed.flatMap((row) => (row.source.kind === "item" && row.source.item.id !== null ? [row.source.item.id] : [])))],
    [listed],
  );
  const titles = useRuleRowsByIds("titles", titleIds, titleIds.length ? manifest : undefined);
  const items = useRuleRowsByIds("publicItems", itemIds, itemIds.length ? manifest : undefined);
  const groups = useMemo(() => {
    const out: Record<BonusGroupKey, SimBonusOption[]> = { title: [], enchantTonic: [], enchantElixir: [], other: [] };
    const named: Record<BonusGroupKey, { row: BonusRow; name: string }[]> = { title: [], enchantTonic: [], enchantElixir: [], other: [] };
    for (const row of listed) {
      const source = row.source;
      const name =
        source.kind === "title"
          ? titles.status === "ready"
            ? titles.value.get(source.sourceId)?.name
            : undefined
          : source.kind === "item" && source.item.id !== null && items.status === "ready"
            ? items.value.get(source.item.id)?.name
            : undefined;
      if (name) named[groupOf(row)].push({ row, name });
    }
    for (const group of Object.keys(named) as BonusGroupKey[]) {
      const members = named[group];
      // 称号可能同名（两个「幸运之术」），同名的都带上 ID，和设置页同一写法。
      const sameName = new Set(
        group === "title" ? members.map((entry) => entry.name).filter((name, index, all) => all.indexOf(name) !== index) : [],
      );
      const nameOf = (row: BonusRow) => {
        const entry = members.find((member) => member.row === row)!;
        return row.source.kind === "title" && sameName.has(entry.name)
          ? `${entry.name} 同名称号 · ID ${row.source.sourceId}`
          : entry.name;
      };
      // 称号与「其他」不合并；妙药、神药同增益的合成一项（与设置面板同一套 bonusOptions）。
      const merged = group === "title" || group === "other" ? members.map((entry) => ({ key: bonusKey(entry.row), keys: [bonusKey(entry.row)], rows: [entry.row] })) : bonusOptions(members.map((entry) => entry.row));
      for (const option of merged) {
        const first = option.rows[0]!;
        out[group].push({
          key: option.key,
          keys: option.keys,
          name: option.rows.length > 1 ? `${GROUP_LABEL[group]}类（${option.rows.map(nameOf).join("、")}）` : nameOf(first),
          percent: (hundredths(first.addedPercent) ?? 0) / 100,
          row: first,
        });
      }
    }
    for (const list of Object.values(out)) list.sort((a, b) => a.percent - b.percent || a.name.localeCompare(b.name, "zh-Hans-CN"));
    return out;
  }, [listed, titles, items]);
  const total = useMemo(() => totalBonus(rows, scene, settings.bonuses), [rows, scene, settings.bonuses]);
  return { rows, groups, total };
}

const percentLabel = (points: number) => `+${Number.isInteger(points) ? points : Number(points.toFixed(2))}%`;

/** 合计（百分点）＝勾选来源 + 「其他 %」。 */
export const bonusPoints = (model: BonusModel, other: number) => model.total.percentagePoints + (Number.isFinite(other) ? other : 0);

function GroupSelect({ group, model }: { group: Exclude<BonusGroupKey, "other">; model: BonusModel }) {
  const { settings, store } = useSimSettings();
  const options = model.groups[group];
  const keys = options.flatMap((option) => option.keys);
  const chosen = options.find((option) => option.keys.some((key) => settings.bonuses.includes(key)))?.key ?? "";
  const valueFirst = group !== "title"; // 妙药、神药数值写在前面
  return (
    <SimField label={GROUP_LABEL[group]}>
      <SimSelect
        label={GROUP_LABEL[group]}
        value={chosen}
        testId={`bonus-${group}`}
        onChange={(next) => store.update((s) => chooseBonus(s, keys, next === "" ? null : next))}
        options={[
          { value: "", label: "无" },
          ...options.map((option) => ({
            value: option.key,
            label: valueFirst ? `${percentLabel(option.percent)} ${option.name}` : `${option.name} ${percentLabel(option.percent)}`,
          })),
        ]}
      />
    </SimField>
  );
}

/**
 * 加成字段。`children` 放场景自己的额外项（强化无；镶嵌是面具）。
 * `other` 是「其他 %」，由调用方持有（不写进本机设置）。
 */
export function BonusFields({
  scene,
  model,
  other,
  onOther,
  children,
}: {
  scene: "forge" | "enchant";
  model: BonusModel;
  other: string;
  onOther: (text: string) => void;
  children?: ReactNode;
}) {
  const { settings, store } = useSimSettings();
  const who = scene === "forge" ? "balt" : "mary";
  const otherValue = Number(other);
  const invalidOther = other.trim() !== "" && !(Number.isFinite(otherValue) && otherValue >= 0 && otherValue <= 100);
  const points = bonusPoints(model, invalidOther ? 0 : otherValue || 0);
  return (
    <>
      <div className="sx-grid">
        <GroupSelect group="title" model={model} />
        <GroupSelect group="enchantTonic" model={model} />
        <GroupSelect group="enchantElixir" model={model} />
        <SimField label={`外交 · ${who === "balt" ? "巴尔特" : "玛丽"}`}>
          <SimSegmented
            label={`外交 · ${who === "balt" ? "巴尔特" : "玛丽"}`}
            testId="bonus-diplomacy"
            value={settings.diplomacy[who]}
            onChange={(level) => store.update((s) => setDiplomacy(s, who, level))}
            options={DIPLOMACY_LEVELS.map((level) => ({ value: level, label: `Lv${level}` }))}
          />
        </SimField>
        {children}
        <SimField label="其他（%）">
          <input
            inputMode="decimal"
            autoComplete="off"
            aria-label="其他（%）"
            aria-invalid={invalidOther}
            value={other}
            onChange={(event) => onOther(event.target.value)}
          />
        </SimField>
      </div>
      <div className="sx-total" data-testid="bonus-total">
        <span>加成合计</span>
        <span>{percentLabel(points)}</span>
      </div>
    </>
  );
}

/** 交给引擎的加成（0～1 小数）：勾选来源 + 其他 %；「其他」不合法时按 0。 */
export function bonusFraction(model: BonusModel, other: string, extraPoints = 0): number {
  const value = Number(other);
  const extra = other.trim() !== "" && Number.isFinite(value) && value >= 0 && value <= 100 ? value : 0;
  return Math.round((bonusPoints(model, 0) + extra + extraPoints) * 100) / 10000;
}
