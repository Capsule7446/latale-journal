import { useEffect, useMemo, useState } from "react";
import type { RuleRows } from "../../../contracts/reading-rules-v1/types.d.ts";
import { ToggleButton, ToggleButtonGroup } from "react-aria-components";
import { ENCHANT_PARAMS, readInteger, readRulePicks } from "../../routes.ts";
import { BonusFields, bonusFraction, useBonusModel } from "../../simulation/BonusFields";
import type { BonusModel } from "../../simulation/BonusFields";
import { runEnchantInWorker } from "../../simulation/client.ts";
import { expectedEnchantOperations } from "../../simulation/enchant.ts";
import type { EnchantFailure, EnchantLogLine, EnchantStats } from "../../simulation/enchant.ts";
import { PriceInput, usePrefersReducedMotion } from "../../simulation/PriceInput";
import { useRestoredResult } from "../../simulation/result-cache.ts";
import { kpiNumber, percentText, tableNumber } from "../../simulation/sim-format.ts";
import {
  AverageGrid,
  DEFAULT_SIM_ROUNDS,
  HistogramCard,
  KpiRow,
  MaterialHead,
  ResultCaption,
  ResultHeading,
  ResultTable,
  RoundsCard,
  SimCard,
  SimField,
  SimFold,
  SimHead,
  SimProgress,
  SimSelect,
  SimToggle,
} from "../../simulation/SimParts";
import type { TableRow } from "../../simulation/SimParts";
import { chooseBonus, elyToRmb, priceTable, useSimSettings } from "../../simulation/settings.ts";
import { SOCKET_TOTAL_BUDGET } from "../../simulation/socket.ts";
import { useMultiRun } from "../../simulation/use-multi-run.ts";
import { formatCount, templateName } from "../shared/format";
import { MaterialRow, keyRef } from "../shared/RecipeBlock";
import { useRuleRowsByIds, useTabEnv } from "../shared/rule-data";
import type { Operation, SeriesRow } from "./enchant-rules";
import { buildChains, buildEnchantPlan, reachableTargets, startLevels, walk } from "./enchant-sim-plan";
import type { SimChain } from "./enchant-sim-plan";

/* ---- 镶嵌试算（原型 P65FsS；design-fixes#114）：①词条与等级 ②成功率 ③失败后果与 RP ④计算次数，下面是结果 ---- */

type Option = RuleRows["enchantOptions"];

const DEFAULT_DURABILITY = 250;
const DEFAULT_BURST = 20;
const FAILURES: readonly { value: EnchantFailure; label: (start: number) => string }[] = [
  { value: "destroy", label: (start) => `道具损坏，从 Lv${start} 重来` },
  { value: "stay", label: () => "只扣材料与 Ely" },
  { value: "down", label: () => "降 1 级" },
];

const levelLabel = (level: number) => `Lv.${level}`;

/** 空白＝没填；0 以上的整数＝数值；其他无效。 */
function parseCount(text: string): { kind: "empty" } | { kind: "value"; value: number } | { kind: "invalid" } {
  const trimmed = text.trim().replaceAll(",", "");
  if (trimmed === "") return { kind: "empty" };
  return /^\d+$/.test(trimmed) && Number.isSafeInteger(Number(trimmed))
    ? { kind: "value", value: Number(trimmed) }
    : { kind: "invalid" };
}

/** 右上角「非洗练／洗练」：洗练的规则与含义资料没有证实，先置灰，只有「非洗练」可选。 */
function ModeToggle() {
  return (
    <ToggleButtonGroup
      className="sim-mode"
      aria-label="洗练"
      selectionMode="single"
      disallowEmptySelection
      selectedKeys={["plain"]}
      data-testid="sim-mode"
    >
      <ToggleButton id="plain" className="sim-mode-option">
        非洗练
      </ToggleButton>
      <ToggleButton id="wash" className="sim-mode-option" isDisabled>
        洗练
      </ToggleButton>
    </ToggleButtonGroup>
  );
}

/** 面具：加成里不分组的道具来源（镶嵌面具），单独一个勾选。 */
function MaskField({ model }: { model: BonusModel }) {
  const { settings, store } = useSimSettings();
  const masks = model.groups.other;
  return (
    <SimField label="面具">
      {masks.length === 0 ? (
        <span className="sx-static">—</span>
      ) : (
        masks.map((mask) => (
          <label key={mask.key} className="sx-check" data-testid="bonus-mask">
            <input
              type="checkbox"
              checked={settings.bonuses.includes(mask.key)}
              onChange={(event) => store.update((s) => chooseBonus(s, [mask.key], event.target.checked ? mask.key : null))}
            />
            {mask.name} +{mask.percent}%
          </label>
        ))
      )}
    </SimField>
  );
}

type Outcome = {
  sig: string;
  stats: EnchantStats;
  log: readonly EnchantLogLine[];
  requested: number;
  stopped: boolean;
  /** 跑的时候填的单价。 */
  prices: Record<string, number>;
  /** 本次的说明（词条、起点→目标）。 */
  routeText: string;
};

function EnchantResults({
  stats,
  log,
  caption,
  targetLevel,
  materialNames,
  prices,
  runPrices,
  elyPerRmb,
  durabilityStart,
  chanceText,
}: {
  stats: EnchantStats;
  log?: readonly EnchantLogLine[];
  caption: string;
  targetLevel: number;
  materialNames: (key: string) => string;
  prices: Readonly<Record<string, number>>;
  runPrices: Readonly<Record<string, number>>;
  elyPerRmb: number | null;
  durabilityStart: number;
  chanceText: string;
}) {
  const keys = Object.keys(stats.materials);
  const used = keys.filter((key) => stats.materials[key]!.max > 0);
  const allPriced = used.every((key) => prices[key] !== undefined);
  const liveMean = allPriced
    ? used.reduce((sum, key) => sum + stats.materials[key]!.mean * prices[key]!, 0) + stats.ely.mean
    : null;
  const fresh = stats.cost !== null && used.every((key) => runPrices[key] === prices[key]);
  const totalStats = fresh
    ? stats.cost
    : liveMean === null
      ? null
      : { min: NaN, median: NaN, p90: NaN, max: NaN, mean: liveMean };
  const rows: TableRow[] = keys.map((key) => {
    const summary = stats.materials[key]!;
    const price = prices[key];
    return {
      key: `material-${key}`,
      head: <MaterialHead item={keyRef(key)} />,
      stats: summary,
      price: key.startsWith("hidden:") ? "—" : <PriceInput id={key} label={materialNames(key)} />,
      value: price === undefined ? "—" : tableNumber(summary.mean * price),
    };
  });
  rows.push({ key: "ely", head: "Ely", stats: stats.ely, price: "—", value: tableNumber(stats.ely.mean) });
  rows.push({
    key: "total",
    head: "总值",
    strong: true,
    stats: totalStats,
    price: "—",
    value: liveMean === null ? "—" : tableNumber(liveMean),
  });
  const rmbOf = (value: number) => elyToRmb(value, elyPerRmb);
  const scaled =
    totalStats !== null && rmbOf(1) !== null
      ? {
          min: rmbOf(totalStats.min)!,
          median: rmbOf(totalStats.median)!,
          p90: rmbOf(totalStats.p90)!,
          max: rmbOf(totalStats.max)!,
          mean: rmbOf(totalStats.mean)!,
        }
      : null;
  rows.push({
    key: "rmb",
    head: "折合人民币",
    stats: scaled,
    price: "—",
    value: scaled ? tableNumber(scaled.mean) : "—",
  });
  const value = stats.value;
  const endText = `${kpiNumber(durabilityStart)} → ${kpiNumber(stats.durability.mean)}`;
  return (
    <>
      <ResultCaption>{caption}</ResultCaption>
      <KpiRow
        title={`${levelLabel(targetLevel)} 最终数值`}
        testId="sim-kpis"
        items={[
          { value: value ? kpiNumber(value.mean) : "—", label: "平均值", testId: "sim-mean" },
          { value: value ? kpiNumber(value.median) : "—", label: "中位数" },
          { value: value ? kpiNumber(value.min) : "—", label: "下限" },
          { value: value ? kpiNumber(value.max) : "—", label: "上限" },
          { value: percentText(stats.directRate), label: "一次直达概率", testId: "sim-direct" },
          { value: "—", label: "理论平均", testId: "sim-theory-attempts" },
        ]}
      />
      <AverageGrid
        testId="sim-averages"
        items={[
          { value: `${kpiNumber(stats.attempts.mean)} 次`, label: "升级尝试" },
          { value: `${kpiNumber(stats.failures.mean)} 次`, label: "失败" },
          { value: `${kpiNumber(stats.bursts.mean)} 次`, label: "人品爆发" },
          { value: kpiNumber(stats.rp.mean), label: "累计 RP" },
          { value: `${kpiNumber(stats.equipment.mean)} 件`, label: "需要装备" },
          { value: endText, label: "耐久度" },
          { value: chanceText, label: "每级成功率" },
          ...(stats.limit > 0 ? [{ value: `${formatCount(stats.limit)} 轮`, label: "到达上限" }] : []),
        ]}
      />
      {value && stats.valueBuckets.length > 0 && (
        <HistogramCard
          title="最终数值分布"
          testId="sim-distribution"
          buckets={stats.valueBuckets}
          rounds={stats.valueRounds}
          mean={value.mean}
          median={value.median}
          xLabel="最终数值"
        />
      )}
      <ResultTable
        title="材料与 Ely"
        testId="sim-material-table"
        rows={rows}
        foot={used.length > 0 && !allPriced ? `未定价 ${used.filter((key) => prices[key] === undefined).length} 种` : undefined}
      />
      {log && log.length > 0 && (
        <SimFold title="操作日志" testId="sim-log">
          <ol className="sx-log-list">
            {log.map((line, index) => (
              <li key={index} data-outcome={line.outcome}>
                {levelLabel(line.fromLevel)} → {levelLabel(line.level)} ·{" "}
                {line.outcome === "success" ? (line.burst ? "成功 · 人品爆发" : "成功") : "失败"}
                {line.effect === "destroy" && " · 道具损坏"}
                {line.effect === "down" && " · 降 1 级"} · 耐久 {formatCount(line.durability)}
              </li>
            ))}
          </ol>
        </SimFold>
      )}
    </>
  );
}

/**
 * 镶嵌试算：只开拼图块 Lv1～10 的普通规则（非洗练）。`operations`：已按装备 `_OptionType` 与已证系列筛过的规则。
 * 词条（属性组）由主页的属性行经 `enchant-group` 带进来；没带就取第一个。
 */
export function EnchantSim({
  operations,
  options,
  series,
}: {
  operations: readonly Operation[];
  options: ReadonlyMap<number, Option>;
  series: ReadonlyMap<number, SeriesRow>;
}) {
  const { manifest, params, update, item } = useTabEnv();
  const chains = useMemo(() => buildChains(operations, options, series), [operations, options, series]);
  const { settings, store } = useSimSettings();
  const bonusModel = useBonusModel("enchant", manifest);
  const reducedMotion = usePrefersReducedMotion();
  const [other, setOther] = useState("0");
  // 单价当场填、不保存：进入试算（或换道具）时从空白开始。
  useEffect(() => store.clearPrices(), [item.id, store]);

  // 词条组、起点、目标、失败后果、耐久度、人品爆发概率都在 URL 里：分享链接与返回都能还原。
  const groupPick = readInteger(params, ENCHANT_PARAMS.group);
  const startPick = readInteger(params, ENCHANT_PARAMS.start);
  const targetPick = readInteger(params, ENCHANT_PARAMS.target);
  const rulePick = readRulePicks(params);
  const schemeParam = readInteger(params, ENCHANT_PARAMS.scheme);
  const scheme = schemeParam !== null && schemeParam < 4 ? schemeParam : 0;
  const failureParam = params.get(ENCHANT_PARAMS.fail);
  const failure: EnchantFailure = failureParam === "stay" || failureParam === "down" ? failureParam : "destroy";
  const startText = params.get(ENCHANT_PARAMS.startValue) ?? "";
  const durabilityText = params.get(ENCHANT_PARAMS.durability) ?? String(DEFAULT_DURABILITY);
  const burstText = params.get(ENCHANT_PARAMS.burst) ?? String(DEFAULT_BURST);
  const ignoreDurability = params.get(ENCHANT_PARAMS.ignoreDurability) === "1";
  const [rounds, setRounds] = useState<number>(DEFAULT_SIM_ROUNDS);
  const multi = useMultiRun<EnchantStats>();
  const [outcome, setOutcome] = useRestoredResult<Outcome>(`${item.id}:enchant`);
  const [problem, setProblem] = useState<string | null>(null);

  const chain: SimChain | undefined = chains.find((entry) => entry.group === groupPick) ?? chains[0];

  // 材料名称：当前属性组所有规则用到的公开道具。
  const itemIds = useMemo(() => {
    const found = new Set<number>();
    for (const list of chain?.byFrom.values() ?? [])
      for (const rule of list)
        for (const material of rule.operation.materials) if (material.item.id !== null) found.add(material.item.id);
    return [...found].sort((a, b) => a - b);
  }, [chain]);
  const names = useRuleRowsByIds("publicItems", itemIds, manifest);
  const nameOf = (key: string) => {
    if (key.startsWith("hidden:")) return "非公开道具";
    const row = names.status === "ready" ? names.value.get(Number(key)) : undefined;
    return row?.name ?? key;
  };

  // 镶嵌材料只取星级拼图块（一星／二星／三星）：二选一的槽里取名字以「X星」开头的那个。
  const isStarBlock = (material: Operation["materials"][number]) => {
    const row = material.item.id !== null && names.status === "ready" ? names.value.get(material.item.id) : undefined;
    return row !== undefined && /^[一二三]星/.test(row.name);
  };

  if (!chain)
    return (
      <section className="sx-page" data-testid="enchant-sim-page">
        <SimHead title="试算" aside={<ModeToggle />} />
        <p className="sx-foot" data-testid="enchant-sim-unavailable">
          —
        </p>
      </section>
    );

  const affix = templateName(chain.option.nameTemplate) ?? "—";
  const starts = startLevels(chain);
  const start = startPick !== null && starts.includes(startPick) ? startPick : starts[0]!;
  const targets = reachableTargets(chain, start, rulePick);
  // 目标默认最高级；链接里的目标走不到就按最高级算。
  const target = targetPick !== null && targets.includes(targetPick) ? targetPick : targets[targets.length - 1];
  const startParsed = parseCount(startText);
  const durabilityParsed = parseCount(durabilityText);
  const burstParsed = parseCount(burstText);
  const burstValid = burstParsed.kind === "empty" || (burstParsed.kind === "value" && burstParsed.value <= 100);
  const durabilityValid = durabilityParsed.kind === "value";
  const path = walk(chain, start, rulePick).filter((rule) => target !== undefined && rule.level <= target);
  const bonus = bonusFraction(bonusModel, other);

  const built =
    target === undefined
      ? ({ ok: false, reason: "—" } as const)
      : startParsed.kind === "invalid"
        ? ({ ok: false, reason: "当前数值请填非负整数" } as const)
        : !durabilityValid
          ? ({ ok: false, reason: "耐久度请填非负整数" } as const)
          : !burstValid
            ? ({ ok: false, reason: "人品爆发概率请填 0～100" } as const)
            : buildEnchantPlan(chain, series, {
                start,
                target,
                pick: rulePick,
                scheme,
                prefer: isStarBlock,
                failure,
                startValue: startParsed.kind === "value" ? startParsed.value : null,
                durability: durabilityParsed.value,
                ignoreDurability,
                bonus,
                burstChance: (burstParsed.kind === "value" ? burstParsed.value : 0) / 100,
              });
  // 签名含加成与全部选择：任何一项变了，旧结果就不再显示。
  const sig = built.ok ? JSON.stringify(built.plan) : "";

  const check = (): string | null => {
    if (!built.ok) return null;
    const expected = expectedEnchantOperations(built.plan);
    if (!Number.isFinite(expected)) return "取定的成功率为 0，留在原级重试永远不会成功";
    if (expected * rounds > SOCKET_TOTAL_BUDGET)
      return `预计要约 ${formatCount(Math.round(expected * rounds))} 次操作，超过一次能跑的范围，请减少轮数`;
    return null;
  };
  const runMany = async () => {
    if (!built.ok || target === undefined) return;
    const message = check();
    setProblem(message);
    if (message) return;
    const { plan } = built;
    const count = rounds;
    const prices = priceTable(settings);
    const routeText = `非洗练 · 普通 · ${affix} · ${levelLabel(start)} → ${levelLabel(target)}`;
    const done = await multi.start((progress) => runEnchantInWorker({ plan, rounds: count, prices }, progress));
    if (!done) return;
    setOutcome({ sig, stats: done.stats, log: done.log, requested: count, stopped: done.stopped === true, prices, routeText });
  };

  const running = multi.state.status === "running";
  const live = multi.state.status === "running" && !reducedMotion ? multi.state.partial : undefined;
  const shown = outcome?.sig === sig ? outcome : null;
  const caption = (count: number, stopped: boolean, requested: number, text: string) =>
    stopped
      ? `${text} · ${formatCount(count)} 轮 · 已停止 · 已跑 ${formatCount(count)} / ${formatCount(requested)} 轮`
      : `${text} · ${formatCount(count)} 轮`;

  const rules = built.ok ? built.rules : path;
  const rateRange = (rule: (typeof rules)[number]) => {
    const { min, max } = rule.operation.probabilityRange;
    return min === max ? `${min}%` : `${min}～${max}%`;
  };
  // 每级成功率：初始耐久度下各级的成功率，范围写 最低～最高。
  const chanceText = (() => {
    if (!built.ok) return "—";
    const base = built.plan.stages.map((stage) => {
      if (!stage.banded) return stage.rateMin;
      if (built.plan.ignoreDurability) return stage.rateMax;
      const raw = built.plan.durability - stage.modifier;
      return raw < stage.rateMin ? stage.rateMin : Math.min(raw, stage.rateMax);
    });
    const low = Math.min(...base);
    const high = Math.max(...base);
    return low === high ? `${low}%` : `${low}～${high}%`;
  })();
  const routeSummary = built.ok && target !== undefined ? `${levelLabel(start)}→${target} · ${chanceText} · ${rules.length} 级` : "—";
  const routeText = `非洗练 · 普通 · ${affix} · ${target === undefined ? "—" : `${levelLabel(start)} → ${levelLabel(target)}`}`;

  const resultProps = {
    targetLevel: target ?? 0,
    materialNames: nameOf,
    prices: settings.prices,
    elyPerRmb: settings.elyPerRmb,
    durabilityStart: durabilityParsed.kind === "value" ? durabilityParsed.value : DEFAULT_DURABILITY,
    chanceText,
  };

  return (
    <section className="sx-page" data-testid="enchant-sim-page">
      <SimHead title={`${affix} · 试算`} aside={<ModeToggle />} />

      <SimCard step={1} title="词条与等级" testId="enchant-levels">
        <div className="sx-grid" data-cols="5">
          <SimField label="系列">
            <SimSelect label="系列" testId="enchant-series" value="normal" options={[{ value: "normal", label: "普通" }]} onChange={() => {}} />
          </SimField>
          <SimField label="词条">
            <SimSelect
              label="词条"
              testId="enchant-group"
              value={String(chain.group)}
              options={chains.map((entry) => ({ value: String(entry.group), label: templateName(entry.option.nameTemplate) ?? "—" }))}
              onChange={(value) =>
                update({
                  [ENCHANT_PARAMS.group]: value,
                  [ENCHANT_PARAMS.start]: null,
                  [ENCHANT_PARAMS.target]: null,
                  [ENCHANT_PARAMS.rules]: null,
                })
              }
            />
          </SimField>
          <SimField label="当前等级">
            <SimSelect
              label="当前等级"
              testId="enchant-start"
              value={String(start)}
              options={starts.map((level) => ({ value: String(level), label: levelLabel(level) }))}
              onChange={(value) => update({ [ENCHANT_PARAMS.start]: value === String(starts[0]) ? null : value, [ENCHANT_PARAMS.target]: null })}
            />
          </SimField>
          <SimField label="当前数值">
            {start > 0 ? (
              <input
                inputMode="numeric"
                autoComplete="off"
                aria-label="当前数值"
                data-testid="enchant-start-value"
                placeholder="—"
                value={startText}
                aria-invalid={startParsed.kind === "invalid"}
                onChange={(event) => update({ [ENCHANT_PARAMS.startValue]: event.target.value || null })}
              />
            ) : (
              <span className="sx-static" data-testid="enchant-start-value">
                —
              </span>
            )}
          </SimField>
          <SimField label="目标等级">
            <SimSelect
              label="目标等级"
              testId="enchant-target"
              value={String(target ?? "")}
              disabled={targets.length === 0}
              options={targets.length ? targets.map((level) => ({ value: String(level), label: levelLabel(level) })) : [{ value: "", label: "—" }]}
              onChange={(value) => update({ [ENCHANT_PARAMS.target]: Number(value) === targets[targets.length - 1] ? null : value })}
            />
          </SimField>
        </div>
      </SimCard>

      <SimCard step={2} title="成功率" testId="enchant-rate">
        <BonusFields scene="enchant" model={bonusModel} other={other} onOther={setOther}>
          <MaskField model={bonusModel} />
        </BonusFields>
        <div className="sx-grid">
          <SimField label="当前强化耐久度">
            <input
              inputMode="numeric"
              autoComplete="off"
              aria-label="当前强化耐久度"
              data-testid="enchant-durability"
              value={durabilityText}
              aria-invalid={!durabilityValid}
              onChange={(event) => update({ [ENCHANT_PARAMS.durability]: event.target.value === String(DEFAULT_DURABILITY) ? null : event.target.value })}
            />
          </SimField>
          <SimField label="保证 100%">
            <SimToggle label="用镶嵌晶石补到 100%" checked={false} disabled onChange={() => {}} />
          </SimField>
          <SimField label="" wide>
            <SimToggle
              label="无视耐久度"
              checked={ignoreDurability}
              onChange={(checked) => update({ [ENCHANT_PARAMS.ignoreDurability]: checked ? "1" : null })}
            />
          </SimField>
        </div>
      </SimCard>

      <SimCard step={3} title="失败后果与 RP" testId="enchant-failure">
        <div className="sx-grid">
          <SimField label="失败后果">
            <div className="sx-radios" role="radiogroup" aria-label="失败后果">
              {FAILURES.map((choice) => (
                <label key={choice.value}>
                  <input
                    type="radio"
                    name="enchant-failure"
                    checked={failure === choice.value}
                    onChange={() => update({ [ENCHANT_PARAMS.fail]: choice.value === "destroy" ? null : choice.value })}
                  />
                  {choice.label(start)}
                </label>
              ))}
            </div>
          </SimField>
          <SimField label="人品爆发概率（%）">
            <input
              inputMode="numeric"
              autoComplete="off"
              aria-label="人品爆发概率（%）"
              data-testid="enchant-burst"
              value={burstText}
              aria-invalid={!burstValid}
              onChange={(event) => update({ [ENCHANT_PARAMS.burst]: event.target.value === String(DEFAULT_BURST) ? null : event.target.value })}
            />
          </SimField>
        </div>
      </SimCard>

      <RoundsCard
        step={4}
        rounds={rounds}
        onRounds={setRounds}
        running={running}
        canStart={built.ok}
        onStart={() => void runMany()}
        onStop={multi.stop}
      />
      {!built.ok && built.reason !== "—" && (
        <p className="sx-foot" role="status" data-testid="sim-blocked">
          {built.reason}
        </p>
      )}
      {problem && (
        <p className="sx-foot" role="alert" data-testid="sim-problem">
          {problem}
        </p>
      )}

      {(running || shown) && built.ok && (
        <section className="sx-results" data-testid="enchant-sim-result" aria-live="polite">
          <ResultHeading step={5} />
          <SimFold title="逐级规则" testId="sim-rules" summary={routeSummary}>
            <table className="sx-rules">
              <thead>
                <tr>
                  <th scope="col">升到</th>
                  <th scope="col">成功率</th>
                  <th scope="col">Ely</th>
                  <th scope="col">材料</th>
                </tr>
              </thead>
              <tbody>
                {built.plan.stages.map((stage, index) => (
                  <tr key={stage.level} data-stage={stage.level}>
                    <th scope="row">{levelLabel(stage.level)}</th>
                    <td>{rateRange(built.rules[index]!)}</td>
                    <td>{formatCount(stage.ely)}</td>
                    <td>
                      {Object.keys(stage.materials).length === 0 ? (
                        "—"
                      ) : (
                        <ul className="material-rows">
                          {Object.entries(stage.materials).map(([key, count]) => (
                            <MaterialRow key={key} item={keyRef(key)} count={count} />
                          ))}
                        </ul>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </SimFold>
          {running && (
            <SimProgress
              done={multi.state.status === "running" ? multi.state.done : 0}
              total={multi.state.status === "running" ? multi.state.total : 0}
              text={`已跑 ${formatCount(multi.state.status === "running" ? multi.state.done : 0)} / ${formatCount(multi.state.status === "running" ? multi.state.total : 0)} 轮`}
            />
          )}
          {live && (
            <EnchantResults
              {...resultProps}
              stats={live}
              caption={caption(live.rounds, false, rounds, routeText)}
              runPrices={settings.prices}
            />
          )}
          {!running && shown && (
            <EnchantResults
              {...resultProps}
              stats={shown.stats}
              log={shown.log}
              caption={caption(shown.stats.rounds, shown.stopped, shown.requested, shown.routeText)}
              runPrices={shown.prices}
            />
          )}
        </section>
      )}
    </section>
  );
}
