import { UseEffects } from "../shared/UseEffectTab";
import { Gate, useItemId, useRelated, useTabEnv } from "../shared/rule-data";
import { TitleBookGrants } from "./TitleBookGrants";

/**
 * 使用效果（消耗品栏）：冷却时间｜有效期｜授予技能｜效果槽（效果原名、持续、配置率原值；
 * 取消槽只写一句）。随机效果也在这张表里，概率只写各槽配置率原值，不推算命中率。
 * 称号书另列所授称号，书面成功率与配置成功率并列。
 */
export function ConsumeUseEffectTab() {
  const id = useItemId();
  const { manifest } = useTabEnv();
  const result = useRelated("itemUseEffects", id);
  return (
    <Gate result={result} what="本件的使用效果">
      {(row) => (
        <>
          <UseEffects row={row} />
          <TitleBookGrants id={id} manifest={manifest} />
        </>
      )}
    </Gate>
  );
}
