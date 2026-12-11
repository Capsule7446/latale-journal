import { Gate, ItemRefView, Section, useItemId, useRelated } from "../shared/rule-data";
import type { RuleRows } from "../../../contracts/reading-rules-v1/types.d.ts";
import { ForgeSim } from "./ForgeSim";
import { RecipeCards } from "./RecipeCards";
import { SubEntry, useSubPage } from "./sub-pages";

type SpecialUpgrade = RuleRows["itemGrowthLinks"]["specialUpgrades"][number];

/** 按来源表分开，保持资料里的先后；不同表的同一条不合并、不取最大、不相加。 */
function groupByTable(rows: SpecialUpgrade[]): Array<[string, SpecialUpgrade[]]> {
  const groups = new Map<string, SpecialUpgrade[]>();
  for (const row of rows) {
    const group = groups.get(row.sourceTable);
    if (group) group.push(row);
    else groups.set(row.sourceTable, [row]);
  }
  return [...groups];
}

function SpecialUpgrades({ rows }: { rows: SpecialUpgrade[] }) {
  if (rows.length === 0) return null;
  return (
    <Section title="特效升级">
      {groupByTable(rows).map(([table, group]) => (
        <table
          key={table}
          className="rule-table special-upgrades"
          data-source-table={table}
        >
          <caption>来源表 {table}</caption>
          <thead>
            <tr>
              <th scope="col">材料</th>
              <th scope="col">结果</th>
              <th scope="col">概率（配置原值）</th>
            </tr>
          </thead>
          <tbody>
            {group.map((row) => (
              <tr key={row.slot}>
                <td className="special-upgrade-material">
                  <ItemRefView item={row.material} />
                </td>
                <td className="special-upgrade-result">
                  <ItemRefView item={row.result} />
                </td>
                <td className="special-upgrade-probability">{row.probabilityRaw}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ))}
    </Section>
  );
}

/**
 * 升阶（评审第十六节）：标题「主件 → 成品」＋灰色「升阶」标记，「试算 →」在标题行右边，下面是配方块，
 * 没有各级详情；特效物品另有「特效升级」。没有升阶方案也没有特效升级时不画（标签本身不出现）。
 * 升阶＝成品换了名字（如 +8 → [觉醒]），判断规则在 PANELS，不在这里。
 */
export function AdvanceTab() {
  const id = useItemId();
  const links = useRelated("itemGrowthLinks", id);
  const sub = useSubPage();
  return (
    <Gate result={links} what="本件的升阶路线">
      {(row) => {
        const advance = row.routes.filter((route) => route.kind === "advance");
        const hasAdvance = advance.length > 0;
        if (sub === "sim" && hasAdvance) return <ForgeSim id={id} links={row} kind="升阶" />;
        return (
          <>
            {hasAdvance && (
              <RecipeCards
                routes={advance}
                actions={
                  <nav className="sub-entries" aria-label="升阶">
                    <SubEntry
                      sub="sim"
                      testId="entry-sim"
                      patch={{ "forge-plan": String(advance[0]!.recipeId) }}
                    >
                      试算
                    </SubEntry>
                  </nav>
                }
              />
            )}
            <SpecialUpgrades rows={row.specialUpgrades} />
          </>
        );
      }}
    </Gate>
  );
}
