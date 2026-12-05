import type { ReactNode } from "react";
import type { Manifest } from "../../../contracts/items-v1/types.d.ts";
import { Gate } from "../../item-show/parts";
import { useRuleRow } from "../../use-reading-rules";
import { formatCount, formatValidity } from "../shared/format";
import { useAllRuleRows } from "../shared/rule-data";
import { growthTypeText, levelCapLines } from "./logic";

/* ---------------------------------------------------------------------------------------------
 * 展示面板下方：游戏道具面板不显示的宠物资料（PANELS 七）。宠物装备 5/1：技能、战斗宠物段、成长形态；
 * 灵宠 8/1：成长形态、初始灵力、期限、升级口粮。渲染在「展示」标签内，不在标签 Env 之下，
 * 所以这里只用 manifest，不含道具跳转。有才出现：没有记录的段落不画；未接入、读取失败照实说。
 * ------------------------------------------------------------------------------------------- */

const quiet = <></>;

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="pet-below-block" aria-label={title}>
      <h3>{title}</h3>
      {children}
    </section>
  );
}

function Skill({ id, manifest }: { id: number; manifest: Manifest | undefined }) {
  const skill = useRuleRow("skills", id, manifest);
  return (
    <li data-skill-id={id}>
      <Gate
        result={skill}
        what={`技能 ${id}`}
        absent={
          <span className="show-note" data-rule-status="absent">
            技能 #{id}：原文无记录
          </span>
        }
      >
        {(row) => (
          <>
            <strong>{row.name ?? `技能 #${id}`}</strong>
            {row.description !== null && (
              <span className="original-text block">{row.description}</span>
            )}
          </>
        )}
      </Gate>
    </li>
  );
}

function Skills({ id, manifest }: { id: number; manifest: Manifest | undefined }) {
  const result = useRuleRow("petSkillItems", id, manifest);
  return (
    <Gate result={result} what="宠物技能" absent={quiet}>
      {(row) =>
        row.skills.length === 0 ? null : (
          <Block title="技能">
            <ul className="plain-list pet-skills" data-testid="pet-skills">
              {[...row.skills]
                .sort((a, b) => a.slot - b.slot)
                .map((skill) => (
                  <Skill key={skill.slot} id={skill.id} manifest={manifest} />
                ))}
            </ul>
          </Block>
        )
      }
    </Gate>
  );
}

function BattlePet({ id, manifest }: { id: number; manifest: Manifest | undefined }) {
  const result = useRuleRow("battlePetProfiles", id, manifest);
  return (
    <Gate result={result} what="战斗宠物段" absent={quiet}>
      {(profile) => (
        <Block title="战斗宠物">
          <dl className="fact-list battle-pet" data-testid="battle-pet">
            <div>
              <dt>品质</dt>
              <dd>{profile.quality}（原值）</dd>
            </div>
            {levelCapLines(profile).map(([label, value]) => (
              <div key={label} data-level-cap={value}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
            <div>
              <dt>成长类型</dt>
              <dd>{growthTypeText(profile)}</dd>
            </div>
          </dl>
        </Block>
      )}
    </Gate>
  );
}

type FormsName = "superPetForms" | "spiritGrowthForms";

/** Lv → form. The form is the producer's class id; its name is not in any package yet, so it is not guessed. */
function GrowthForms({
  name,
  id,
  manifest,
}: {
  name: FormsName;
  id: number;
  manifest: Manifest | undefined;
}) {
  const result = useRuleRow(name, id, manifest);
  return (
    <Gate result={result} what="成长形态" absent={quiet}>
      {(row) =>
        row.forms.length === 0 ? null : (
          <Block title="成长形态">
            <ol className="plain-list growth-forms" data-testid="growth-forms">
              {[...row.forms]
                .sort((a, b) => a.slot - b.slot)
                .map((form) => (
                  <li key={form.slot} data-form-level={form.level}>
                    Lv.{form.level} → 形态 #{form.formClassId}
                  </li>
                ))}
            </ol>
            <p className="muted">形态名称资料未接入，只显示形态编号。</p>
          </Block>
        )
      }
    </Gate>
  );
}

function FoodName({ id, manifest }: { id: number; manifest: Manifest | undefined }) {
  const item = useRuleRow("publicItems", id, manifest);
  return <>{item.status === "ready" ? item.value.name : `道具 #${id}`}</>;
}

function Foods({ manifest }: { manifest: Manifest | undefined }) {
  const result = useAllRuleRows("spiritFood", manifest);
  return (
    <Gate result={result} what="升级口粮" absent={quiet}>
      {(rows) => (
        <Block title="升级口粮">
          <ul className="plain-list spirit-foods" data-testid="spirit-foods">
            {rows.map((food) => (
              <li key={food.id} data-food={food.id}>
                <FoodName id={food.id} manifest={manifest} />
                <small className="quantity">
                  {" "}
                  每次有效喂食 +{formatCount(food.spiritPerEffectiveFeeding)} 灵力
                </small>
              </li>
            ))}
          </ul>
        </Block>
      )}
    </Gate>
  );
}

function SpiritFacts({ id, manifest }: { id: number; manifest: Manifest | undefined }) {
  const form = useRuleRow("spiritPetForms", id, manifest);
  const use = useRuleRow("itemUseEffects", id, manifest);
  return (
    <>
      <Gate result={form} what="初始灵力" absent={quiet}>
        {(row) => (
          <Block title="初始灵力">
            <p data-testid="spirit-initial">{formatCount(row.initialSpirit)}</p>
          </Block>
        )}
      </Gate>
      <Gate result={use} what="期限" absent={quiet}>
        {(row) =>
          row.validityHours === null ? null : (
            <Block title="期限">
              <p data-testid="spirit-validity">有效期 {formatValidity(row.validityHours)}</p>
            </Block>
          )
        }
      </Gate>
    </>
  );
}

export function PetShowBelow({
  nativeType,
  id,
  manifest,
}: {
  nativeType: string | null;
  id: number;
  manifest: Manifest | undefined;
}) {
  if (nativeType === "5/1")
    return (
      <div className="pet-below" data-pet-below="equipment">
        <Skills id={id} manifest={manifest} />
        <BattlePet id={id} manifest={manifest} />
        <GrowthForms name="superPetForms" id={id} manifest={manifest} />
      </div>
    );
  if (nativeType === "8/1")
    return (
      <div className="pet-below" data-pet-below="spirit">
        <GrowthForms name="spiritGrowthForms" id={id} manifest={manifest} />
        <SpiritFacts id={id} manifest={manifest} />
        <Foods manifest={manifest} />
      </div>
    );
  return null;
}
