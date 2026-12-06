import { Gate, ItemRefView, Rule, Section, useItemId, useRelated } from "../shared/rule-data";

/** 角色宝石窗口 13 个孔：彩色孔 ＋ 红／黄／蓝各 1～4 号孔。 */
export const GEM_WINDOW_SLOTS = 13;

/**
 * 装备位置：宝石不嵌进装备，只嵌在角色宝石窗口的孔里。孔位编号用资料原值；
 * 编号与孔名（彩色／红黄蓝）的对应、开启顺序资料未证，不猜。
 */
export function GemSlotTab() {
  const id = useItemId();
  const result = useRelated("gemItemPositions", id);
  return (
    <Gate result={result} what="本件的宝石孔位">
      {(row) => (
        <>
          <Section
            title="角色宝石窗口"
            note={`共 ${GEM_WINDOW_SLOTS} 个孔；宝石不嵌进装备。孔位用资料原编号，编号与孔名的对应资料未接入。`}
          >
            <ol className="gem-window" aria-label="宝石孔位">
              {Array.from({ length: GEM_WINDOW_SLOTS }, (_, index) => {
                const slot = index + 1;
                const own = slot === row.position;
                const linked = row.linkedPositions.includes(slot);
                return (
                  <li
                    key={slot}
                    data-slot={slot}
                    data-own={own}
                    data-linked={linked}
                    aria-current={own ? "true" : undefined}
                  >
                    孔位 {slot}
                    {own && <small> · 本宝石</small>}
                    {linked && <small> · 关联孔位</small>}
                  </li>
                );
              })}
            </ol>
            <p className="muted">
              孔位原值 {row.position}
              {row.linkedPositions.length > 0 && `；关联孔位 ${row.linkedPositions.join("、")}`}
              ；开启顺序资料未证，不写顺序。
            </p>
          </Section>
          <Rule
            name="gemPositionMembers"
            id={row.position}
            missing={<p className="muted">该孔位的其他宝石资料没有记录。</p>}
          >
            {(members) => (
              <Section title="同孔位其他宝石">
                <ul className="gem-members">
                  {members.gems.map((gem) => (
                    <li
                      key={gem.slot}
                      aria-current={
                        gem.item.state === "resolved" && gem.item.id === id
                          ? "true"
                          : undefined
                      }
                    >
                      <ItemRefView item={gem.item} />
                    </li>
                  ))}
                </ul>
              </Section>
            )}
          </Rule>
        </>
      )}
    </Gate>
  );
}
