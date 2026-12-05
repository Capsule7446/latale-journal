import { Empty } from "../../components";
import { formatCount } from "../shared/format";
import {
  Gate,
  Limited,
  Rule,
  Section,
  Unproven,
  useItemId,
  useRelated,
} from "../shared/rule-data";
import { HOLD_LABEL, QUEST_LIMIT, groupQuestLinks } from "./links";
import type { QuestLink } from "./links";

/** Quest name from the quests package; the id stays when the name or the quest itself is missing. */
function QuestName({ id }: { id: number }) {
  return (
    <Rule
      name="quests"
      id={id}
      missing={
        <span data-quest-id={id}>
          任务 #{id}
          <small className="muted"> · 任务资料无记录</small>
        </span>
      }
    >
      {(quest) => (
        <span data-quest-id={id}>
          {quest.name ?? (
            <>
              任务 #{id}
              <small className="muted"> · 名称未收录</small>
            </>
          )}
        </span>
      )}
    </Rule>
  );
}

function LinkRow({ link, tier }: { link: QuestLink; tier: boolean }) {
  return (
    <li className="source-row" data-quest-link={link.questId} data-role={link.role}>
      <QuestName id={link.questId} />
      {link.count === null ? (
        <small className="muted">数量未记录</small>
      ) : (
        <small className="quantity"> × {formatCount(link.count)}</small>
      )}
      {tier && link.rewardTierId !== null && (
        <small className="muted" data-reward-tier={link.rewardTierId}>
          {" "}
          · 奖励档 #{link.rewardTierId}
        </small>
      )}
    </li>
  );
}

/**
 * 关联任务：四组从上到下（接任务时得到｜任务目标｜交任务时扣除｜完成奖励），每行任务名 × 数量。
 * 持有要求不是扣除，单列；奖励各档不相加。所属任务是道具自带的任务编号，读法待证，只显示原值。
 * 任务详情的跳转由 latale-journal#6 接入，这里不造链接。
 */
export function QuestRelTab() {
  const id = useItemId();
  const result = useRelated("itemQuestLinks", id);
  return (
    <Gate result={result} what="本件的关联任务">
      {(row) => {
        const { groups, holds } = groupQuestLinks(row.links);
        return (
          <div className="quest-links" data-testid="quest-links">
            {row.ownerQuestRaw !== null && (
              <Section title="所属任务">
                <p data-owner-quest={row.ownerQuestRaw}>
                  任务编号原值 {row.ownerQuestRaw}
                  <Unproven>读法待证</Unproven>
                </p>
              </Section>
            )}
            {groups.map((group) => (
              <Section
                key={group.role}
                title={group.label}
                note={
                  group.role === "reward"
                    ? "奖励各档各自独立，不相加。"
                    : undefined
                }
              >
                <ul className="source-list" data-role={group.role}>
                  <Limited
                    rows={group.rows.map((link) => (
                      <LinkRow
                        key={link.slot}
                        link={link}
                        tier={group.role === "reward"}
                      />
                    ))}
                    limit={QUEST_LIMIT}
                    label={group.label}
                    noun="个任务"
                  />
                </ul>
              </Section>
            ))}
            {holds.length > 0 && (
              <Section
                title={HOLD_LABEL}
                note="只要求持有，不等于任务会扣除，也不并入上面四组。"
              >
                <ul className="source-list" data-role="holdRequirement">
                  <Limited
                    rows={holds.map((link) => (
                      <LinkRow key={link.slot} link={link} tier={false} />
                    ))}
                    limit={QUEST_LIMIT}
                    label={HOLD_LABEL}
                    noun="个任务"
                  />
                </ul>
              </Section>
            )}
            {groups.length === 0 && holds.length === 0 && (
              <Empty title="无任务关系">
                本件只有所属任务编号，没有已证的任务关系；这不表示游戏里没有。
              </Empty>
            )}
            <p className="muted">任务详情页的跳转随 latale-journal#6 接入。</p>
          </div>
        );
      }}
    </Gate>
  );
}
