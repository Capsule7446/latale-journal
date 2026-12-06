import { useMemo, useState } from "react";
import type { ReactNode } from "react";
import type { ItemRef, RuleRows } from "../../../contracts/reading-rules-v1/types.d.ts";
import type { RoutePlan } from "../../display-model.ts";
import { pickRecipe, readSimParams, simParamNames, writeRates } from "../../routes.ts";
import type { FailChoice, SimGroup } from "../../routes.ts";
import { SettingsPanel } from "../../simulation/SettingsPanel";
import { elyToRmb, priceTable, totalBonus, useSimSettings } from "../../simulation/settings.ts";
import type { BonusRow } from "../../simulation/settings.ts";
import { ENHANCE_ATTEMPT_LIMIT } from "../../simulation/engine.ts";
import { runEngineInWorker } from "../../simulation/client.ts";
import { SimHistory } from "../../simulation/History";
import { sharedHistoryStore } from "../../simulation/history-store.ts";
import { MultiResult } from "../../simulation/MultiResult";
import { bonusText, multiSummary, settingsSignature } from "../../simulation/record.ts";
import { useRestoredResult } from "../../simulation/result-cache.ts";
import type { Seed } from "../../simulation/rng.ts";
import { SimRunBar } from "../../simulation/SimRunBar";
import type { SeriesStats } from "../../simulation/stats.ts";
import { DEFAULT_ROUNDS, useMultiRun } from "../../simulation/use-multi-run.ts";
import { formatCount } from "../shared/format";
import { MaterialList } from "../shared/parts";
import {
  Gate,
  ItemRefView,
  Section,
  Unproven,
  itemRef,
  useAllRuleRows,
  useItemId,
  useRelated,
  useRuleRowsByIds,
  useTabEnv,
} from "../shared/rule-data";
import {
  CHAIN_END_NOTE,
  ForgeProbability,
  PartChange,
  useForgeRoute,
  useRefineRoute,
} from "./growth";
import type { AbyssCandidate, ForgeCandidate } from "./growth";
import {
  buildSimulation,
  forgeStageInput,
  refineStageInput,
  runSimulation,
  targetLabel,
  valueOfUsage,
} from "./forge-sim";
import type { StageInput } from "./forge-sim";

/* ---- 一阶的展示行：普通强化与燃练共用同一张表 ---- */

type OptionRow = {
  recipeId: number;
  /** 成功后得到的道具（资料里没有成品则 null）。 */
  result: ItemRef | null;
  resultId: number | null;
  input: StageInput;
  cells: {
    result: ReactNode;
    materials: ReactNode;
    ely: ReactNode;
    probability: ReactNode;
    hint: ReactNode;
    failure: ReactNode;
  };
};
type StageRow = { fromId: number; options: OptionRow[]; pickedId: number | null };

const NOT_CONNECTED = <span className="muted">资料未接入</span>;
const UNSET_NOTE = (choice: FailChoice) => (
  <>
    <span className="muted">未配独立失败结果 </span>
    <Unproven>未证，按你选的算：{choice === "restart" ? "主件消失、从头再来" : "留在本阶"}</Unproven>
  </>
);

function forgeRow(
  { route, recipe }: ForgeCandidate,
  fromId: number,
  result: number | null,
  choice: FailChoice,
): OptionRow {
  const input = forgeStageInput(route.recipeId, fromId, recipe);
  if (!recipe)
    return {
      recipeId: route.recipeId,
      result: null,
      resultId: result,
      input,
      cells: {
        result: <span className="muted">配方 #{route.recipeId} 在资料中没有记录</span>,
        materials: null,
        ely: null,
        probability: null,
        hint: null,
        failure: null,
      },
    };
  const { failure } = recipe;
  return {
    recipeId: route.recipeId,
    result: recipe.result,
    resultId: result,
    input,
    cells: {
      result: (
        <>
          <ItemRefView item={recipe.result} />
          <small className="muted"> · {route.kind === "advance" ? "升阶" : "强化"}</small>
          {route.kind === "advance" && <PartChange partChange={route.partChange} />}
        </>
      ),
      materials: <MaterialList materials={recipe.materials} showQuality />,
      // 契约里普通强化没有费用字段：不写 0。
      ely: NOT_CONNECTED,
      probability: <ForgeProbability probability={recipe.probability} />,
      hint: failure.hint ? (
        <span className="original-text">{failure.hint}</span>
      ) : (
        <span className="muted">原文未收录（提示代码 {failure.hintCode}）</span>
      ),
      failure: (
        <ul className="plain-list failure-list">
          <li>
            失败后得到：
            {failure.result ? <ItemRefView item={failure.result} /> : UNSET_NOTE(choice)}
          </li>
          {failure.extra && (
            <li>
              额外产物：
              <ItemRefView item={failure.extra.item} count={failure.extra.count} />
            </li>
          )}
        </ul>
      ),
    },
  };
}

function refineRow(
  { recipeId, recipe }: AbyssCandidate,
  fromId: number,
  result: number | null,
  choice: FailChoice,
): OptionRow {
  const input = refineStageInput(recipeId, fromId, recipe);
  if (!recipe)
    return {
      recipeId,
      result: null,
      resultId: result,
      input,
      cells: {
        result: <span className="muted">燃练方案 #{recipeId} 在资料中没有记录</span>,
        materials: null,
        ely: null,
        probability: null,
        hint: null,
        failure: null,
      },
    };
  return {
    recipeId,
    result: recipe.result,
    resultId: result,
    input,
    cells: {
      result: <ItemRefView item={recipe.result} />,
      materials: <MaterialList materials={recipe.materials} />,
      ely: <span data-ely={recipe.feeEly}>{formatCount(recipe.feeEly)}</span>,
      probability: <span data-probability="open">{recipe.basePercent}%</span>,
      hint: (
        <span className="muted">失败提示代码 {recipe.failureHintCode}（原文未导出）</span>
      ),
      failure: (
        <ul className="plain-list failure-list">
          <li>失败后得到：{UNSET_NOTE(choice)}</li>
        </ul>
      ),
    },
  };
}

function stageRows<T>(
  plan: RoutePlan<T>,
  toRow: (data: T, fromId: number, result: number | null) => OptionRow,
): StageRow[] {
  return plan.stages.map((stage) => ({
    fromId: stage.fromId,
    pickedId: stage.picked?.id ?? null,
    options: stage.options.map((option) => toRow(option.data, stage.fromId, option.result)),
  }));
}

/* ---- 一组路线（普通强化＋升阶／奈落燃练）：目标阶、路线表、模拟区 ---- */

type GroupProps = {
  group: SimGroup;
  title: string;
  note: string;
  plan: RoutePlan<unknown>;
  stages: StageRow[];
  names: ReadonlyMap<number, string>;
  /** 成功率加成（0～1 小数）；燃练资料没有证实的加成，传 0。 */
  bonus: number;
  bonusNote: ReactNode;
  /** 本版资料有 Ely 时为 true；否则结果不报 Ely 合计。 */
  hasEly: boolean;
};

const END_LABEL = {
  completed: "到达目标阶",
  destroyed: "失败后得到路线外的道具，本次结束",
  limit: `到达 ${formatCount(ENHANCE_ATTEMPT_LIMIT)} 次上限，已停止`,
} as const;

type SingleRound = ReturnType<typeof runSimulation>;
/** 本次结果；sig 是路线与选择（不含加成、单价），settingsSig 是当时的加成与单价。 */
type Outcome =
  | { kind: "single"; sig: string; settingsSig: string; round: SingleRound }
  | { kind: "multi"; sig: string; settingsSig: string; seed: Seed; stats: SeriesStats };

const materialName = (names: ReadonlyMap<number, string>, key: string) =>
  names.get(Number(key)) ?? (/^\d+$/.test(key) ? `道具 #${key}` : "非公开道具");

function SimResult({
  round,
  materialKeys,
  names,
  hasEly,
}: {
  round: ReturnType<typeof runSimulation>;
  materialKeys: readonly string[];
  names: ReadonlyMap<number, string>;
  hasEly: boolean;
}) {
  const { settings } = useSimSettings();
  const usage = round.materials;
  const value = valueOfUsage(usage, settings.prices);
  const total = value.priced + (hasEly ? round.ely : 0);
  const rmb = value.complete ? elyToRmb(total, settings.elyPerRmb) : null;
  const usedKeys = materialKeys.filter((key) => (usage[key] ?? 0) > 0);
  const nameOf = (key: string) => materialName(names, key);
  return (
    <div className="sim-result" data-testid="sim-result" data-status={round.status}>
      <dl className="fact-list">
        <div><dt>总次数</dt><dd data-testid="sim-attempts">{formatCount(round.attempts)}</dd></div>
        <div><dt>成功</dt><dd data-testid="sim-successes">{formatCount(round.successes)}</dd></div>
        <div><dt>失败</dt><dd data-testid="sim-failures">{formatCount(round.failures)}</dd></div>
        <div><dt>结束</dt><dd>{END_LABEL[round.status]}</dd></div>
        <div>
          <dt>Ely</dt>
          <dd data-testid="sim-ely">
            {hasEly ? formatCount(round.ely) : "资料未接入（本版没有这类配方的 Ely，不按 0 计）"}
          </dd>
        </div>
      </dl>
      <h5>材料用量</h5>
      {usedKeys.length === 0 ? (
        <p className="muted">本次没有用到另投材料。</p>
      ) : (
        <ul className="plain-list" data-testid="sim-materials">
          {usedKeys.map((key) => (
            <li key={key} data-material={key}>
              {nameOf(key)} × {formatCount(usage[key]!)}
              {!Object.hasOwn(settings.prices, key) && <small className="muted"> · 未定价</small>}
            </li>
          ))}
        </ul>
      )}
      <p data-testid="sim-total">
        折算总值：
        {value.complete ? (
          <>
            {formatCount(total)} Ely
            {!hasEly && <span className="muted">（只含材料，不含 Ely：资料未接入）</span>}
            {rmb !== null ? (
              <span className="muted"> ≈ ¥{rmb.toFixed(2)}</span>
            ) : (
              <span className="muted"> · 未填人民币比例</span>
            )}
          </>
        ) : (
          <span className="muted">
            未定价（{value.unpriced.map(nameOf).join("、")}），不给合计
            {usedKeys.length > value.unpriced.length &&
              `；已定价的材料 ${formatCount(value.priced)} Ely`}
          </span>
        )}
      </p>
      <p className="muted">按配置成功率随机模拟，每次结果不同；配置率不是服内实得概率。</p>
    </div>
  );
}

function RouteGroup({ group, title, note, plan, stages, names, bonus, bonusNote, hasEly }: GroupProps) {
  const { params, update, item } = useTabEnv();
  const { settings } = useSimSettings();
  const paramNames = simParamNames(group);
  // 目标阶、所选方案、失败选择、区间内取值都在 URL 里：分享链接与返回都能还原。
  const { target: requested, picks, fail, percents } = readSimParams(params, group);
  const [outcome, setOutcome] = useRestoredResult<Outcome>(`${item.id}:${group}`);
  const [rounds, setRounds] = useState<number>(DEFAULT_ROUNDS);
  const multi = useMultiRun();

  const picked = stages.filter((stage) => stage.pickedId !== null);
  const target = requested !== null && requested <= picked.length ? requested : null;
  const optionOf = (stage: StageRow) => stage.options.find((o) => o.recipeId === stage.pickedId);
  const inputs = picked.map((stage) => optionOf(stage)!.input);
  const build = target ? buildSimulation(inputs, target, { unset: fail, percents, bonus }) : null;
  // 加成属于设置，不进签名：改了加成，结果仍在，只提示它按运行时的设置算。
  const sig = build?.ok ? JSON.stringify([group, { ...build.config, bonus: 0 }]) : "";
  const settingsSig = settingsSignature(settings);

  const nameOf = (stage: StageRow) => {
    const option = optionOf(stage)!;
    return option.result?.id != null
      ? (names.get(option.result.id) ?? `道具 #${option.result.id}`)
      : "非公开道具";
  };
  const more = plan.end === "choose" || plan.end === "limit";

  const record = (mode: "single" | "multi", count: number, summary: string) => {
    if (!target) return;
    sharedHistoryStore().add(String(item.id), {
      scene: group,
      mode,
      rounds: count,
      target: `+${target}`,
      bonus: bonusText(bonus * 100),
      plan: `配方 ${picked.slice(0, target).map((stage) => `#${stage.pickedId}`).join("、")}`,
      summary,
    });
  };
  const runOnce = () => {
    if (!build?.ok) return;
    multi.reset();
    const round = runSimulation(build.config);
    setOutcome({ kind: "single", sig, settingsSig, round });
    const value = valueOfUsage(round.materials, settings.prices);
    record(
      "single",
      1,
      `${formatCount(round.attempts)} 次（成功 ${formatCount(round.successes)}／失败 ${formatCount(round.failures)}）` +
        (hasEly ? ` · ${formatCount(round.ely)} Ely` : "") +
        (value.complete
          ? ` · 折算总值 ${formatCount(value.priced + (hasEly ? round.ely : 0))} Ely`
          : " · 折算总值：有材料未定价"),
    );
  };
  const runMany = async () => {
    if (!build?.ok) return;
    const { config } = build;
    const prices = priceTable(settings);
    const count = rounds;
    const done = await multi.start((progress) => runEngineInWorker({ config, rounds: count, prices }, progress));
    if (!done) return;
    setOutcome({ kind: "multi", sig, settingsSig, seed: done.seed, stats: done.stats });
    record("multi", count, multiSummary(done.stats, hasEly));
  };

  return (
    <Section
      title={title}
      aside={
        <span className="muted" data-testid={`${group}-stage-count`}>
          共 {picked.length} 阶{more ? "以上" : ""}
        </span>
      }
      note={note}
    >
      <div className="sim-target">
        <label htmlFor={`${group}-target`}>目标阶</label>
        <select
          id={`${group}-target`}
          value={target ?? ""}
          onChange={(event) => update({ [paramNames.target]: event.target.value || null })}
        >
          <option value="">选择目标阶</option>
          {picked.map((stage, index) => (
            <option key={stage.fromId} value={index + 1}>
              {targetLabel(index + 1, picked.length)} · {nameOf(stage)}
            </option>
          ))}
        </select>
      </div>

      {stages.map((stage, index) => (
        <section
          className="growth-stage"
          key={stage.fromId}
          data-stage={index + 1}
          data-picked={stage.pickedId ?? ""}
        >
          <h4>
            第 {index + 1} 阶 · 从 <ItemRefView item={itemRef(stage.fromId)} />
            {stage.options.length > 1 && (
              <small className="muted">
                {" "}
                · {stage.options.length} 个方案{stage.pickedId === null ? "，请选一个" : ""}
              </small>
            )}
          </h4>
          <table className="rule-table growth-table" data-kind={group}>
            <thead>
              <tr>
                {stage.options.length > 1 && <th scope="col">方案</th>}
                <th scope="col">成品</th>
                <th scope="col">另投材料（每次）</th>
                <th scope="col">Ely</th>
                <th scope="col">成功率（配置）</th>
                <th scope="col">失败提示原文</th>
                <th scope="col">失败后得到／额外产物</th>
              </tr>
            </thead>
            <tbody>
              {stage.options.map((option, ordinal) => {
                const chosen = option.recipeId === stage.pickedId;
                const range = option.input.range;
                const percent = range ? Math.min(range.max, Math.max(range.min, percents[option.recipeId] ?? range.min)) : null;
                return (
                  <tr key={option.recipeId} data-recipe={option.recipeId} data-chosen={chosen}>
                    {stage.options.length > 1 && (
                      <td>
                        <label className="check-label">
                          <input
                            type="radio"
                            name={`${group}-stage-${index + 1}`}
                            checked={chosen}
                            onChange={() =>
                              update({
                                [paramNames.plan]: pickRecipe(
                                  picks,
                                  stage.options.map((o) => o.recipeId),
                                  option.recipeId,
                                ),
                              })
                            }
                          />
                          <span>方案 {ordinal + 1}</span>
                        </label>
                      </td>
                    )}
                    {option.cells.materials === null ? (
                      <td colSpan={6}>{option.cells.result}</td>
                    ) : (
                      <>
                        <th scope="row">{option.cells.result}</th>
                        <td>{option.cells.materials}</td>
                        <td>{option.cells.ely}</td>
                        <td>
                          {option.cells.probability}
                          {chosen && range && range.min < range.max && percent !== null && (
                            <div className="sim-percent">
                              <label htmlFor={`${group}-rate-${option.recipeId}`}>
                                取值（{range.min}～{range.max}%，默认下限）
                              </label>
                              <input
                                id={`${group}-rate-${option.recipeId}`}
                                type="number"
                                min={range.min}
                                max={range.max}
                                step="any"
                                value={percent}
                                onChange={(event) => {
                                  const value = event.target.valueAsNumber;
                                  update({
                                    [paramNames.rate]: writeRates({
                                      ...percents,
                                      [option.recipeId]: Number.isFinite(value) ? value : range.min,
                                    }),
                                  });
                                }}
                              />
                            </div>
                          )}
                        </td>
                        <td>{option.cells.hint}</td>
                        <td>{option.cells.failure}</td>
                      </>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      ))}
      <p className="muted" data-testid={`${group}-chain-end`}>
        {plan.end === "choose" ? "此阶有多个方案，选一个才能继续往后列。" : CHAIN_END_NOTE[plan.end]}
      </p>

      {target !== null && build && (
        <div className="sim-run" data-testid={`${group}-sim`} aria-live="polite">
          <h4>模拟 · 到 +{target}</h4>
          {!build.ok ? (
            <p className="sim-warning" role="status" data-testid="sim-blocked">
              第 {build.stage} 阶{build.reason}：这条路线不出模拟按钮。
            </p>
          ) : (
            <>
              {build.unsetStages.length > 0 && (
                <fieldset className="sim-fail">
                  <legend>
                    第 {build.unsetStages.join("、")} 阶没配失败结果，失败后 <Unproven>未证，按你选的算</Unproven>
                  </legend>
                  {(["stay", "restart"] as const).map((choice) => (
                    <label key={choice} className="check-label">
                      <input
                        type="radio"
                        name={`${group}-fail`}
                        checked={fail === choice}
                        onChange={() => update({ [paramNames.fail]: choice === "stay" ? null : choice })}
                      />
                      <span>{choice === "stay" ? "留在本阶" : "主件消失、从头再来"}</span>
                    </label>
                  ))}
                  {fail === "restart" && (
                    <p className="muted">重新取得主件的花费不计入用量。</p>
                  )}
                </fieldset>
              )}
              <p className="muted">
                按配置成功率模拟，配置率不是服内实得概率。{bonusNote}
              </p>
              <SimRunBar
                canRun
                rounds={rounds}
                onRounds={setRounds}
                run={multi.state}
                onSingle={runOnce}
                onMulti={() => void runMany()}
                onCancel={multi.cancel}
              />
              {outcome?.sig === sig && outcome.settingsSig !== settingsSig && (
                <p className="muted" role="status" data-testid="sim-stale">
                  加成或材料单价在这次结果之后改过：下面仍是按当时设置算的结果，重新模拟才会更新。
                </p>
              )}
              {outcome?.sig === sig && outcome.kind === "single" && build.ok && (
                <SimResult round={outcome.round} materialKeys={build.materialKeys} names={names} hasEly={hasEly} />
              )}
              {outcome?.sig === sig && outcome.kind === "multi" && (
                <MultiResult
                  stats={outcome.stats}
                  hasEly={hasEly}
                  elyPerRmb={settings.elyPerRmb}
                  nameOf={(key) => materialName(names, key)}
                  statusLine={`共 ${formatCount(outcome.stats.rounds)} 轮：${END_LABEL.completed} ${formatCount(outcome.stats.status.completed)}、${END_LABEL.destroyed} ${formatCount(outcome.stats.status.destroyed)}${outcome.stats.status.limit > 0 ? `、${END_LABEL.limit} ${formatCount(outcome.stats.status.limit)}` : ""}。种子 ${String(outcome.seed)}。`}
                  limitNote={`有 ${formatCount(outcome.stats.status.limit)} 轮达到 ${formatCount(ENHANCE_ATTEMPT_LIMIT)} 次上限后停止，这些轮没有完成。`}
                />
              )}
            </>
          )}
        </div>
      )}
    </Section>
  );
}

/* ---- 标签本体 ---- */

function ForgeBody({ id, links }: { id: number; links: RuleRows["itemGrowthLinks"] }) {
  const { manifest, params } = useTabEnv();
  const { settings } = useSimSettings();
  const forgeParams = readSimParams(params, "forge");
  const refineParams = readSimParams(params, "refine");
  const forge = useForgeRoute(id, forgeParams.picks, manifest);
  const refine = useRefineRoute(id, refineParams.picks, manifest);
  const bonusRows = useAllRuleRows("successRateBonusSources", manifest);
  const rows: BonusRow[] = bonusRows.status === "ready" ? bonusRows.value : [];

  const forgeStagesRows = useMemo(
    () =>
      forge.status === "ready"
        ? stageRows(forge.value, (data, from, result) => forgeRow(data, from, result, forgeParams.fail))
        : [],
    [forge, forgeParams.fail],
  );
  const refineStagesRows = useMemo(
    () =>
      refine.status === "ready"
        ? stageRows(refine.value, (data, from, result) => refineRow(data, from, result, refineParams.fail))
        : [],
    [refine, refineParams.fail],
  );

  // 名称：成品与材料都来自 publicItems；没有记录的保留编号。
  const wanted = useMemo(() => {
    const ids = new Set<number>();
    for (const stage of [...forgeStagesRows, ...refineStagesRows]) {
      for (const option of stage.options) {
        if (option.result?.id != null) ids.add(option.result.id);
        for (const { key } of option.input.materials) if (/^\d+$/.test(key)) ids.add(Number(key));
      }
    }
    return [...ids].sort((a, b) => a - b);
  }, [forgeStagesRows, refineStagesRows]);
  const nameRows = useRuleRowsByIds("publicItems", wanted, manifest);
  const names = useMemo(() => {
    const map = new Map<number, string>();
    if (nameRows.status === "ready")
      for (const [itemId, row] of nameRows.value) map.set(itemId, row.name);
    return map;
  }, [nameRows]);

  const materials = useMemo(() => {
    const keys = new Set<number>();
    for (const stage of [...forgeStagesRows, ...refineStagesRows])
      for (const option of stage.options)
        for (const { key } of option.input.materials) if (/^\d+$/.test(key)) keys.add(Number(key));
    return [...keys].sort((a, b) => a - b).map((itemId) => ({
      id: String(itemId),
      name: names.get(itemId) ?? `道具 ${itemId}`,
    }));
  }, [forgeStagesRows, refineStagesRows, names]);

  const bonus = totalBonus(rows, "forge", settings.bonuses);
  const hasForge = links.routes.length > 0;
  const hasRefining = links.refiningRecipeIds.length > 0;

  return (
    <>
      {hasForge && (
        <Gate result={forge} what="强化路线">
          {(plan) => (
            <RouteGroup
              group="forge"
              title="普通强化与升阶"
              note="从本件逐阶列出，可以跨升阶；同一主件有多个方案（分叉、按品质分）时由你选。配置率只是资料里的配置，不是服内实得概率。"
              plan={plan}
              stages={forgeStagesRows}
              names={names}
              bonus={bonus.fraction}
              bonusNote={`成功率加成 +${bonus.percentagePoints}%（在上方设置里勾选）；加成后超过 100% 按 100% 算。`}
              hasEly={false}
            />
          )}
        </Gate>
      )}
      {hasRefining && (
        <Gate result={refine} what="奈落燃练路线">
          {(plan) => (
            <RouteGroup
              group="refine"
              title="奈落燃练"
              note="燃练线和普通强化线不相连，单独列；燃练表没有失败结果列，失败后果由你选。"
              plan={plan}
              stages={refineStagesRows}
              names={names}
              bonus={0}
              bonusNote="成功率加成对燃练没有证实，不加。"
              hasEly
            />
          )}
        </Gate>
      )}
      {(hasForge || hasRefining) && <SimHistory itemId={String(id)} />}
      {(hasForge || hasRefining) && (
        <details className="sim-settings-details">
          <summary>模拟设置：加成、材料单价、人民币比例</summary>
          <SettingsPanel scene="forge" bonusSources={rows} materials={materials} />
        </details>
      )}
      <p className="muted">普通强化与升阶的费用（Ely）本版资料未导出，未接入；燃练的 Ely 来自燃练表。</p>
    </>
  );
}

/** 强化：按「主件 → 成品」逐阶列出整条路线（可跨升阶），选目标阶后可随机模拟；燃练另成一组。 */
export function ForgeTab() {
  const id = useItemId();
  const links = useRelated("itemGrowthLinks", id);
  return (
    <Gate result={links} what="本件的强化路线">
      {(row) => <ForgeBody key={id} id={id} links={row} />}
    </Gate>
  );
}
