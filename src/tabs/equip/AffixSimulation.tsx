import { useMemo, useState } from "react";
import { X } from "lucide-react";
import type { ItemRef, RuleRows } from "../../../contracts/reading-rules-v1/types.d.ts";
import { WASH_PARAMS } from "../../routes.ts";
import {
  DEFAULT_SIM_ROUNDS,
  KpiRow,
  MaterialHead,
  ResultCaption,
  ResultHeading,
  ResultTable,
  RoundsCard,
  SimCard,
  SimHead,
  SimSelect,
} from "../../simulation/SimParts.tsx";
import type { TableRow } from "../../simulation/SimParts.tsx";
import { PriceInput } from "../../simulation/PriceInput.tsx";
import { useSimSettings } from "../../simulation/settings.ts";
import { formatCount } from "../shared/format";
import { Gate, ItemRefView, Rule, useItemId, useRelated, useRuleRowsByIds, useTabEnv } from "../shared/rule-data";
import { plainName } from "./affix-format";
import { tierRows, type AffixLine, type TierRow } from "./affix-tiers";

type FeeBand = RuleRows["puzzleResetFeeBands"];

/** 指定词条一行：词条（候选里的一行）、最低档、最低数值；档与数值留空＝不限。 */
interface TargetRow {
  slot: number;
  level: string;
  text: string;
}

interface Choice {
  line: AffixLine;
  name: string;
  tiers: TierRow[];
  /** 各档的等级（升序），供「最低档」下拉。 */
  levels: number[];
}

/** URL：`行:最低档:最低数值;…`，后两项可空。 */
function readRows(params: URLSearchParams, known: ReadonlySet<number>): TargetRow[] {
  const rows: TargetRow[] = [];
  for (const part of (params.get(WASH_PARAMS.targets) ?? "").split(";")) {
    const [slot, level = "", text = ""] = part.split(":");
    const id = Number(slot);
    if (Number.isInteger(id) && known.has(id) && !rows.some((row) => row.slot === id))
      rows.push({ slot: id, level: /^\d{1,3}$/.test(level) ? level : "", text });
  }
  return rows;
}
const writeRows = (rows: readonly TargetRow[]) => rows.map((row) => `${row.slot}:${row.level}:${row.text}`).join(";");

/**
 * 普通候选词条 · 洗练试算（原型 c1IYiH／Fta8W；design-fixes#114 第 4 批）：版式完整，只显示已证实的内容。
 * 目标词条所在的候选行、各档的初始范围与档内占比（与普通候选词条标签同一来源 `affixCandidateSets`）、
 * 每次洗练的材料与数量（费档）有值；抽取方式、命中率、平均次数、分布、品质、条数、每次 Ely 没有证据，
 * 写「—」，「开始计算」置灰。以后抽取规则证实，只需把计算接到这个版式上。
 */
export function AffixSimulation() {
  const id = useItemId();
  const link = useRelated("itemAffixCandidates", id);
  return (
    <section className="sx-page" data-testid="affix-sim-page">
      <SimHead title="普通候选词条 · 洗练试算" />
      <Gate result={link} what="本件的候选词条">
        {(row) => (
          <Rule name="affixCandidateSets" id={row.setId} missing={<p className="sx-foot">—</p>}>
            {(set) => <Options lines={set.lines} />}
          </Rule>
        )}
      </Gate>
    </section>
  );
}

function Options({ lines }: { lines: AffixLine[] }) {
  const { manifest } = useTabEnv();
  const optionIds = useMemo(() => [...new Set(lines.flatMap((line) => line.optionIds))], [lines]);
  const options = useRuleRowsByIds("enchantOptions", optionIds, manifest);
  const candidate = useRelated("puzzleResetCandidates", useItemId());
  const feeBandIds = candidate.status === "ready" ? candidate.value.feeBandIds : [];
  const bands = useRuleRowsByIds("puzzleResetFeeBands", feeBandIds, manifest);
  return (
    <Gate result={options} what="词条的各档范围">
      {(optionRows) => {
        const choices: Choice[] = lines.flatMap((line): Choice[] => {
          const name = plainName(line.nameTemplate);
          if (name === null) return [];
          const levels = [
            ...new Set(line.optionIds.flatMap((optionId) => (optionRows.has(optionId) ? [optionRows.get(optionId)!.level] : []))),
          ].sort((a, b) => a - b);
          return [{ line, name, tiers: tierRows(line, optionRows), levels }];
        });
        // 费档：覆盖道具定义等级的那一条；没有就没有材料。
        let band: FeeBand | null = null;
        if (candidate.status === "ready" && bands.status === "ready") {
          const level = candidate.value.definitionLevel;
          band =
            feeBandIds
              .map((bandId) => bands.value.get(bandId))
              .find((row): row is FeeBand => row !== undefined && level >= row.levels.min && level <= row.levels.max) ?? null;
        }
        return choices.length === 0 ? <p className="sx-foot">—</p> : <Form choices={choices} band={band} />;
      }}
    </Gate>
  );
}

function Form({ choices, band }: { choices: Choice[]; band: FeeBand | null }) {
  const { params, update } = useTabEnv();
  const [rounds, setRounds] = useState<number>(DEFAULT_SIM_ROUNDS);
  const bySlot = useMemo(() => new Map(choices.map((choice) => [choice.line.slot, choice])), [choices]);
  const read = readRows(params, new Set(bySlot.keys()));
  const rows: TargetRow[] = read.length > 0 ? read : [{ slot: choices[0]!.line.slot, level: "", text: "" }];
  const free = choices.filter((choice) => !rows.some((row) => row.slot === choice.line.slot));
  const setRows = (next: readonly TargetRow[]) => update({ [WASH_PARAMS.targets]: writeRows(next) });
  const edit = (index: number, change: Partial<TargetRow>) =>
    setRows(rows.map((row, at) => (at === index ? { ...row, ...change } : row)));
  const names = rows.map((row) => bySlot.get(row.slot)!.name).join("、");
  const material: ItemRef | null = band?.material && band.count > 0 ? band.material : null;
  // 单价只是界面输入（不预填；没填按「未定价」计）。洗练没有抽取模型，所以填了也不推算任何数。
  const { settings } = useSimSettings();
  const prices = settings.prices;
  const materialId = material?.id != null ? String(material.id) : null;

  return (
    <>
      <SimCard step={1} title="指定词条" testId="affix-targets">
        <ul className="sx-target-list">
          {rows.map((row, index) => {
            const choice = bySlot.get(row.slot)!;
            return (
              <li key={row.slot} className="sx-target-row" data-tier-row data-slot={row.slot}>
                <div className="sx-field">
                  <span className="sx-label">词条</span>
                  <SimSelect
                    label={`词条 ${index + 1}`}
                    testId="affix-attribute"
                    value={String(row.slot)}
                    options={choices
                      .filter((entry) => entry.line.slot === row.slot || free.includes(entry))
                      .map((entry) => ({ value: String(entry.line.slot), label: entry.name }))}
                    onChange={(value) => edit(index, { slot: Number(value), level: "", text: "" })}
                  />
                </div>
                <div className="sx-field">
                  <span className="sx-label">最低档</span>
                  <SimSelect
                    label={`最低档 ${index + 1}`}
                    testId="affix-level"
                    value={row.level}
                    options={[{ value: "", label: "不限" }, ...choice.levels.map((level) => ({ value: String(level), label: `Lv${level}` }))]}
                    onChange={(level) => edit(index, { level })}
                  />
                </div>
                <div className="sx-field">
                  <span className="sx-label">最低数值</span>
                  <input
                    inputMode="numeric"
                    autoComplete="off"
                    aria-label={`最低数值 ${index + 1}`}
                    data-testid="affix-min"
                    placeholder={valueRange(choice.tiers)}
                    value={row.text}
                    onChange={(event) => edit(index, { text: event.target.value })}
                  />
                </div>
                <button
                  type="button"
                  className="sx-icon-button"
                  aria-label={`删除词条 ${index + 1}`}
                  disabled={rows.length === 1}
                  onClick={() => setRows(rows.filter((_, at) => at !== index))}
                >
                  <X aria-hidden="true" />
                </button>
                <table className="sx-tier-table" data-testid="affix-tiers">
                  <thead>
                    <tr>
                      <th scope="col">档</th>
                      <th scope="col">初始范围</th>
                      <th scope="col">档内占比</th>
                    </tr>
                  </thead>
                  <tbody>
                    {choice.tiers.map((tier) => (
                      <tr key={tier.key} data-tier={tier.tier}>
                        <th scope="row">{tier.tier}</th>
                        <td data-label="初始范围">{tier.range}</td>
                        <td data-label="档内占比">{tier.share}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </li>
            );
          })}
        </ul>
        <button
          type="button"
          className="sx-pill"
          data-testid="affix-add"
          disabled={free.length === 0}
          onClick={() => setRows([...rows, { slot: free[0]!.line.slot, level: "", text: "" }])}
        >
          添加词条
        </button>
      </SimCard>

      <SimCard step={2} title="品质" testId="affix-quality" narrowField>
        <div className="sx-field">
          <span className="sx-label">品质</span>
          <SimSelect label="品质" testId="affix-quality-select" value="" options={[{ value: "", label: "—" }]} onChange={() => undefined} disabled />
        </div>
        <dl className="sx-facts" data-testid="affix-facts">
          <div data-fact="lines">
            <dt>条数</dt>
            <dd>—</dd>
          </div>
          <div data-fact="material">
            <dt>{material ? <>每次 <ItemRefView item={material} /></> : "每次材料"}</dt>
            <dd>{material ? `× ${formatCount(band!.count)}` : "—"}</dd>
          </div>
          <div data-fact="ely">
            <dt>每次 Ely</dt>
            <dd>—</dd>
          </div>
        </dl>
      </SimCard>

      <RoundsCard step={3} rounds={rounds} onRounds={setRounds} running={false} canStart={false} onStart={() => undefined} />

      <section className="sx-results" data-testid="affix-result">
        <ResultHeading step={4} />
        {/* 说明行「品质 · 词条 · N 轮」（原型 c1IYiH）：品质没有已证的值，写「—」，与上面置灰的品质一致。 */}
        <ResultCaption>
          — · {names} · {formatCount(rounds)} 轮
        </ResultCaption>
        <KpiRow
          title="洗练次数"
          testId="sim-kpis"
          items={[
            { value: "—", label: "平均", testId: "sim-average-attempts" },
            { value: "—", label: "中位数" },
            { value: "—", label: "下限" },
            { value: "—", label: "上限" },
            { value: "—", label: "单次概率", testId: "sim-single-chance" },
          ]}
        />
        <figure className="sx-chart" data-testid="sim-distribution">
          <figcaption>次数分布</figcaption>
          <p className="sx-foot">—</p>
        </figure>
        <ResultTable
          title="材料与 Ely"
          testId="sim-material-table"
          rows={emptyRows(material, materialId)}
          foot={material && materialId !== null && prices[materialId] === undefined ? "未定价 1 种" : undefined}
        />
      </section>
    </>
  );
}

/** 该词条各档合起来的可抽范围，供「最低数值」占位；读不到写「—」。 */
function valueRange(tiers: readonly TierRow[]): string {
  const ranges = tiers.map((tier) => tier.range).filter((range) => range !== "—");
  if (ranges.length === 0) return "—";
  const first = ranges[0]!.split(" ~ ")[0]!;
  const last = ranges[ranges.length - 1]!.split(" ~ ").pop()!;
  return first === last ? first : `${first}～${last}`;
}

/** 结果表：没有抽取方式，统计列全部写「—」；材料行带名称。 */
function emptyRows(material: ItemRef | null, materialId: string | null): TableRow[] {
  const blank = { stats: null, price: "—", value: "—" } as const;
  return [
    ...(material
      ? [
          {
            key: "material",
            head: <MaterialHead item={material} />,
            ...blank,
            price: materialId === null ? "—" : <PriceInput id={materialId} label={`材料 ${materialId}`} />,
          },
        ]
      : []),
    { key: "ely", head: "Ely", ...blank },
    { key: "total", head: "总值", strong: true, ...blank },
  ];
}
