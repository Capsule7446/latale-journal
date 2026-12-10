import type { ReactNode } from "react";
import type { RuleRows } from "../../../contracts/reading-rules-v1/types.d.ts";
import { CooldownGroup } from "../consume/CooldownGroup";
import {
  formatCooldown,
  formatDuration,
  formatEffectDuration,
  formatValidity,
} from "../shared/format";
import { Facts } from "../shared/parts";
import { Gate, Rule, Section, Unproven, useItemId, useRelated } from "../shared/rule-data";

type Row = RuleRows["itemUseEffects"];

/** Effect type 54 means "used for cancelling" and is not listed as an effect (PANELS 四). */
export const CANCEL_EFFECT_TYPE = 54;

/** Configured rate raw is out of 10000; shown with its raw value, never as a final hit chance. */
export const configuredRate = (raw: number) => `${raw / 100}%`;

function EffectRow({ effect, row }: { effect: Row["effects"][number]; row: Row }) {
  const stated = row.statedDurations.find((entry) => entry.slot === effect.slot);
  const result = useRelated("growthEffects", effect.effectId);
  const info = result.status === "ready" ? result.value : undefined;
  return (
    <tr data-effect={effect.effectId}>
      <th scope="row">
        {info?.name ?? `效果 #${effect.effectId}`}
        {!info && (
          <small className="muted">
            {" "}
            · {result.status === "absent" ? "名称未收录" : result.status === "error" ? "读取失败" : "读取中…"}
          </small>
        )}
        {info?.description && (
          <small className="original-text block">{info.description}</small>
        )}
        {info?.buffId != null && (
          // Buff 原名与原说明不在当前契约里；只留编号，不猜名字。
          <small className="muted block" data-buff={info.buffId}>
            关联 Buff #{info.buffId} · 名称与原说明资料未接入
          </small>
        )}
      </th>
      <td>
        {info?.durationTenthsOfSecond == null
          ? "—"
          : formatEffectDuration(info.durationTenthsOfSecond)}
        {stated && stated.comparison === "conflict" && (
          <small className="muted" data-duration-conflict="true">
            {" "}
            · 说明另写 {formatDuration(stated.statedTenthsOfSecond)}，与配置不一致
          </small>
        )}
      </td>
      <td>
        {info ? (
          <>
            {configuredRate(info.configuredProbabilityRaw)}
            <small className="muted"> · 配置率原值 {info.configuredProbabilityRaw}</small>
          </>
        ) : (
          "—"
        )}
      </td>
    </tr>
  );
}

export function UseEffects({ row }: { row: Row }) {
  const listed = row.effects.filter(
    (effect) => effect.effectType !== CANCEL_EFFECT_TYPE && !effect.cancelsSameKind,
  );
  const cancels = row.effects.length - listed.length;
  const facts: [string, ReactNode][] = [];
  if (row.cooldownTenthsOfSecond !== null)
    facts.push(["冷却时间", formatCooldown(row.cooldownTenthsOfSecond)]);
  if (row.validityHours !== null) facts.push(["有效期", formatValidity(row.validityHours)]);
  return (
    <>
      {facts.length > 0 && <Facts rows={facts} />}
      {row.grantedSkills.length > 0 && (
        <Section title="授予技能">
          <ul className="plain-list granted-skills">
            {row.grantedSkills.map((skill) => (
              <li key={skill.slot}>
                <Rule
                  name="skills"
                  id={skill.skillId}
                  missing={<span>技能 #{skill.skillId}<small className="muted"> · 名称未收录</small></span>}
                >
                  {(info) => <span>{info.name ?? `技能 #${skill.skillId}`}</span>}
                </Rule>
                <small className="quantity"> Lv.{skill.level}</small>
              </li>
            ))}
          </ul>
        </Section>
      )}
      {listed.length > 0 && (
        <Section title="效果">
          <table className="rule-table use-effects">
            <thead>
              <tr>
                <th scope="col">效果</th>
                <th scope="col">持续</th>
                <th scope="col">概率（配置）</th>
              </tr>
            </thead>
            <tbody>
              {listed.map((effect) => (
                <EffectRow key={effect.slot} effect={effect} row={row} />
              ))}
            </tbody>
          </table>
        </Section>
      )}
      {cancels > 0 && (
        <p className="muted">
          另有 {cancels} 个「用于取消」的槽未列出：使用后清除同类的其他效果
          <Unproven>推断</Unproven>
        </p>
      )}
      <CooldownGroup
        selfId={row.id}
        applyGroupId={row.cooldownApplyGroupId}
        selfCooldown={row.cooldownTenthsOfSecond}
      />
    </>
  );
}

/** 使用效果：冷却时间｜有效期｜授予技能（原名＋等级）｜效果槽｜同组道具（装备特效仍画在展示）。 */
export function UseEffectTab() {
  const id = useItemId();
  const result = useRelated("itemUseEffects", id);
  return (
    <Gate result={result} what="本件的使用效果">
      {(row) => <UseEffects row={row} />}
    </Gate>
  );
}
