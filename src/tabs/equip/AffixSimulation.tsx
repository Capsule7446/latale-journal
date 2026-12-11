import { useMemo, useState } from "react";
import { X } from "lucide-react";
import type { ItemRef, RuleRows } from "../../../contracts/reading-rules-v1/types.d.ts";
import { WASH_PARAMS } from "../../routes.ts";
import { PriceInput } from "../../simulation/PriceInput.tsx";
import {
  PLAIN_WASH_ATTEMPT_LIMIT,
  listLevels,
  listValueRange,
  samplePlainWash,
  singleWashChance,
  totalWeight,
  type WashList,
  type WashTarget,
} from "../../simulation/plain-wash.ts";
import { randomSeed, createRng } from "../../simulation/rng.ts";
import { useRestoredResult } from "../../simulation/result-cache.ts";
import { kpiNumber, percentText, tableNumber } from "../../simulation/sim-format.ts";
import {
  DEFAULT_SIM_ROUNDS,
  HistogramCard,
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
import { useSimSettings } from "../../simulation/settings.ts";
import { histogram, summarize } from "../../simulation/stats.ts";
import type { Summary } from "../../simulation/stats.ts";
import { formatCount } from "../shared/format";
import { Gate, ItemRefView, Rule, useItemId, useRuleRowsByIds, useTabEnv } from "../shared/rule-data";
import { plainName } from "./affix-format";

type Candidate = RuleRows["puzzleResetCandidates"];
type Group = RuleRows["puzzleResetGroups"];
type FeeBand = RuleRows["puzzleResetFeeBands"];

/** 指定词条一行：词条（列表）、最低档、最低数值；档与数值留空＝不限。 */
interface TargetRow {
  list: number;
  level: string;
  text: string;
}

/** URL：`列表:最低档:最低数值;…`，后两项可空。 */
function readRows(params: URLSearchParams, known: ReadonlySet<number>): TargetRow[] {
  const rows: TargetRow[] = [];
  for (const part of (params.get(WASH_PARAMS.targets) ?? "").split(";")) {
    const [list, level = "", text = ""] = part.split(":");
    const id = Number(list);
    if (Number.isInteger(id) && known.has(id) && !rows.some((row) => row.list === id))
      rows.push({ list: id, level: /^\d{1,3}$/.test(level) ? level : "", text });
  }
  return rows;
}
const writeRows = (rows: readonly TargetRow[]) => rows.map((row) => `${row.list}:${row.level}:${row.text}`).join(";");

const parseInteger = (text: string): number | null => {
  const trimmed = text.trim();
  return /^\d{1,9}$/.test(trimmed) ? Number(trimmed) : null;
};

const scale = (summary: Summary, factor: number): Summary => ({
  min: summary.min * factor,
  median: summary.median * factor,
  p90: summary.p90 * factor,
  max: summary.max * factor,
  mean: summary.mean * factor,
});

/**
 * 普通候选词条 · 洗练试算（原型 c1IYiH／Fta8W；design-fixes#114 第 4 批）：
 * 读本件的拼图重置候选组（组 → 列表 → 档、权重、初始范围）与费档，按 `plain-wash.ts` 的推算模型模拟。
 * ① 指定词条 ② 品质（没有资料字段，写「—」）③ 计算次数 ④ 结果。
 */
export function AffixSimulation() {
  const id = useItemId();
  return (
    <section className="sx-page" data-testid="affix-sim-page">
      <SimHead title="普通候选词条 · 洗练试算" />
      <Rule name="puzzleResetCandidates" id={id} missing={<p className="sx-foot">—</p>}>
        {(candidate) =>
          candidate.groupId === null ? (
            <p className="sx-foot">—</p>
          ) : (
            <Rule name="puzzleResetGroups" id={candidate.groupId} missing={<p className="sx-foot">—</p>}>
              {(group) => <Lists candidate={candidate} group={group} />}
            </Rule>
          )
        }
      </Rule>
    </section>
  );
}

function Lists({ candidate, group }: { candidate: Candidate; group: Group }) {
  const { manifest } = useTabEnv();
  const listIds = useMemo(() => group.lists.map((entry) => entry.listId), [group]);
  const lists = useRuleRowsByIds("puzzleResetLists", listIds, manifest);
  return (
    <Gate result={lists} what="拼图重置候选列表">
      {(rows) => <Options candidate={candidate} group={group} listRows={rows} />}
    </Gate>
  );
}

function Options({
  candidate,
  group,
  listRows,
}: {
  candidate: Candidate;
  group: Group;
  listRows: Map<number, RuleRows["puzzleResetLists"]>;
}) {
  const { manifest } = useTabEnv();
  const optionIds = useMemo(
    () => [...new Set([...listRows.values()].flatMap((list) => list.tiers.map((tier) => tier.optionId)))],
    [listRows],
  );
  const options = useRuleRowsByIds("enchantOptions", optionIds, manifest);
  const bands = useRuleRowsByIds("puzzleResetFeeBands", candidate.feeBandIds, manifest);
  return (
    <Gate result={options} what="词条的各档范围">
      {(optionRows) => (
        <Gate result={bands} what="拼图重置费档">
          {(bandRows) => {
            const washLists: WashList[] = group.lists.flatMap((entry): WashList[] => {
              const list = listRows.get(entry.listId);
              if (!list) return [];
              const tiers = list.tiers.flatMap((tier) => {
                const option = optionRows.get(tier.optionId);
                return tier.state === "resolved" && option
                  ? [{ level: option.level, weight: tier.weight, min: option.initialRange.min, max: option.initialRange.max }]
                  : [];
              });
              const named = list.tiers
                .map((tier) => optionRows.get(tier.optionId))
                .find((option) => option !== undefined);
              return [{ id: entry.listId, name: (named && plainName(named.nameTemplate)) ?? "—", tiers }];
            });
            const band = candidate.feeBandIds
              .map((bandId) => bandRows.get(bandId))
              .find((row): row is FeeBand => row !== undefined && candidate.definitionLevel >= row.levels.min && candidate.definitionLevel <= row.levels.max);
            return <Form lists={washLists} band={band ?? null} />;
          }}
        </Gate>
      )}
    </Gate>
  );
}

interface Outcome {
  /** 指定词条与条数；变了，结果就不属于当前选择。 */
  sig: string;
  names: string;
  attempts: number[];
  limited: number;
  chance: number;
}

function Form({ lists, band }: { lists: readonly WashList[]; band: FeeBand | null }) {
  const { params, update, item } = useTabEnv();
  const { settings } = useSimSettings();
  const [result, setResult] = useRestoredResult<Outcome>(`${item.id}:affix`);
  const [rounds, setRounds] = useState<number>(DEFAULT_SIM_ROUNDS);

  // 能指定的词条：有名字、至少一档有权重。
  const choices = useMemo(() => lists.filter((list) => list.name !== "—" && totalWeight(list) > 0), [lists]);
  const byId = useMemo(() => new Map(choices.map((list) => [list.id, list])), [choices]);
  const read = readRows(params, new Set(byId.keys()));
  const rows: TargetRow[] = read.length > 0 ? read : choices[0] ? [{ list: choices[0].id, level: "", text: "" }] : [];
  const maxLines = lists.length;
  const linesText = params.get(WASH_PARAMS.lines) ?? "";
  const parsedLines = linesText === "" ? 1 : parseInteger(linesText);
  const lines = parsedLines === null ? null : parsedLines;

  const checked = rows.map((row) => {
    const list = byId.get(row.list)!;
    const range = listValueRange(list)!;
    const value = row.text.trim() === "" ? null : parseInteger(row.text);
    const problem =
      row.text.trim() !== "" && value === null
        ? "请填整数"
        : value !== null && value > range.max
          ? `超过可抽上限 ${formatCount(range.max)}`
          : null;
    return { row, list, range, value, problem };
  });
  const targets: WashTarget[] = checked.map((entry) => ({
    list: entry.row.list,
    minLevel: entry.row.level === "" ? null : Number(entry.row.level),
    minValue: entry.value,
  }));
  const rowProblem = checked.find((entry) => entry.problem)?.problem ?? null;
  const linesProblem =
    lines === null || lines < 1 || lines > maxLines ? `条数 1～${maxLines}` : lines < rows.length ? `至少 ${rows.length} 条` : null;
  const blocked = rows.length === 0 ? "—" : (rowProblem ?? linesProblem);
  const chance = useMemo(
    () => (blocked === null && lines !== null ? singleWashChance(lists, lines, targets) : null),
    [blocked, lines, lists, JSON.stringify(targets)], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const names = checked.map((entry) => entry.list.name).join("、");
  const sig = JSON.stringify([targets, lines]);

  const setRows = (next: readonly TargetRow[]) => update({ [WASH_PARAMS.targets]: writeRows(next) });
  const edit = (index: number, change: Partial<TargetRow>) =>
    setRows(rows.map((row, at) => (at === index ? { ...row, ...change } : row)));
  const free = choices.filter((list) => !rows.some((row) => row.list === list.id));

  const run = () => {
    if (blocked !== null || chance === null) return;
    const done = samplePlainWash(chance, rounds, createRng(randomSeed()));
    setResult({ sig, names, attempts: done.attempts, limited: done.limited, chance });
  };
  const shown = result?.sig === sig && Array.isArray(result.attempts) ? result : null;
  const material: ItemRef | null = band && band.material && band.count > 0 ? band.material : null;

  return (
    <>
      <SimCard step={1} title="指定词条" testId="affix-targets">
        <ul className="sx-target-list">
          {checked.map(({ row, list, range, problem }, index) => (
            <li key={row.list} className="sx-target-row" data-tier-row data-list={row.list}>
              <div className="sx-field">
                <span className="sx-label">词条</span>
                <SimSelect
                  label={`词条 ${index + 1}`}
                  testId="affix-attribute"
                  value={String(row.list)}
                  options={choices
                    .filter((entry) => entry.id === row.list || free.includes(entry))
                    .map((entry) => ({ value: String(entry.id), label: entry.name }))}
                  onChange={(value) => edit(index, { list: Number(value), level: "", text: "" })}
                />
              </div>
              <div className="sx-field">
                <span className="sx-label">最低档</span>
                <SimSelect
                  label={`最低档 ${index + 1}`}
                  testId="affix-level"
                  value={row.level}
                  options={[{ value: "", label: "不限" }, ...listLevels(list).map((level) => ({ value: String(level), label: `Lv${level}` }))]}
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
                  placeholder={range.min === range.max ? String(range.min) : `${range.min}～${range.max}`}
                  value={row.text}
                  aria-invalid={problem !== null}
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
            </li>
          ))}
        </ul>
        <button
          type="button"
          className="sx-pill"
          data-testid="affix-add"
          disabled={free.length === 0 || rows.length >= maxLines}
          onClick={() => setRows([...rows, { list: free[0]!.id, level: "", text: "" }])}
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
          <div>
            <dt>条数</dt>
            <dd>
              <input
                inputMode="numeric"
                autoComplete="off"
                aria-label="条数"
                data-testid="affix-lines"
                className="sx-facts-input"
                value={linesText === "" ? "1" : linesText}
                aria-invalid={linesProblem !== null}
                onChange={(event) => update({ [WASH_PARAMS.lines]: event.target.value })}
              />
            </dd>
          </div>
          <div data-fact="material">
            <dt>每次 {material ? <ItemRefView item={material} /> : "材料"}</dt>
            <dd>{material ? `× ${formatCount(band!.count)}` : "—"}</dd>
          </div>
          <div data-fact="ely">
            <dt>每次 Ely</dt>
            <dd>—</dd>
          </div>
        </dl>
      </SimCard>

      <RoundsCard step={3} rounds={rounds} onRounds={setRounds} running={false} canStart={blocked === null} onStart={run} />
      {blocked !== null && blocked !== "—" && (
        <p className="sx-foot" role="alert" data-testid="sim-blocked">
          {blocked}
        </p>
      )}

      {shown && blocked === null && (
        <section className="sx-results" data-testid="affix-result" aria-live="polite">
          <ResultHeading step={4} />
          <AffixResults
            caption={`${shown.names} · ${formatCount(shown.attempts.length)} 轮`}
            attempts={shown.attempts}
            limited={shown.limited}
            chance={shown.chance}
            material={material}
            count={band?.count ?? 0}
            prices={settings.prices}
          />
        </section>
      )}
    </>
  );
}

function AffixResults({
  caption,
  attempts,
  limited,
  chance,
  material,
  count,
  prices,
}: {
  caption: string;
  attempts: readonly number[];
  limited: number;
  chance: number;
  material: ItemRef | null;
  count: number;
  prices: Readonly<Record<string, number>>;
}) {
  const stats = useMemo(() => summarize(attempts), [attempts]);
  const buckets = useMemo(() => histogram(attempts, 20), [attempts]);
  const key = material?.id === null || material === null ? null : String(material.id);
  const price = key === null ? undefined : prices[key];

  const rows: TableRow[] = [];
  if (material && count > 0) {
    rows.push({
      key: "material",
      head: <MaterialHead item={material} />,
      stats: scale(stats, count),
      price: key === null ? "—" : <PriceInput id={key} label={`材料 ${key}`} />,
      value: price === undefined ? "—" : tableNumber(stats.mean * count * price),
    });
  }
  // 每次 Ely、总值、折合人民币：没有每次 Ely 的资料，不拿材料价冒充总值。
  rows.push({ key: "ely", head: "Ely", stats: null, price: "—", value: "—" });
  rows.push({ key: "total", head: "总值", strong: true, stats: null, price: "—", value: "—" });
  rows.push({ key: "rmb", head: "折合人民币", stats: null, price: "—", value: "—" });
  const unpriced = material && count > 0 && price === undefined ? 1 : 0;

  return (
    <>
      <ResultCaption>{caption}</ResultCaption>
      <KpiRow
        title="洗练次数"
        testId="sim-kpis"
        items={[
          { value: kpiNumber(stats.mean), label: "平均", testId: "sim-average-attempts" },
          { value: kpiNumber(stats.median), label: "中位数" },
          { value: kpiNumber(stats.min), label: "下限" },
          { value: kpiNumber(stats.max), label: "上限" },
          { value: percentText(chance), label: "单次概率", testId: "sim-single-chance" },
        ]}
      />
      <HistogramCard
        title="次数分布"
        testId="sim-distribution"
        buckets={buckets}
        rounds={attempts.length}
        mean={stats.mean}
        median={stats.median}
        xLabel="洗练次数"
      />
      <ResultTable
        title="材料与 Ely"
        testId="sim-material-table"
        rows={rows}
        foot={unpriced > 0 ? `未定价 ${unpriced} 种` : undefined}
      />
      {limited > 0 && (
        <p className="sx-foot" data-testid="sim-limited">
          {formatCount(limited)} 轮达到 {formatCount(PLAIN_WASH_ATTEMPT_LIMIT)} 次仍未命中，按 {formatCount(PLAIN_WASH_ATTEMPT_LIMIT)} 次计
        </p>
      )}
    </>
  );
}
