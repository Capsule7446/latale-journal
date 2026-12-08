import { useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import type {
  CatalogsRow,
  Member,
  QuestIndexRow,
} from "../../contracts/quests-v1/types.d.ts";
import { Empty, Loading, Pager, Retry } from "../components";
import { pageState } from "../catalog";
import type { Update } from "../navigation";
import {
  activityLine,
  browsePosition,
  chestLines,
  kindWord,
  leavesOf,
  levelBandText,
  membersTotal,
  neighbours,
  nodeName,
  parseStopKey,
  pointGoalText,
  searchPointMissions,
  stopKey,
  stopsOf,
} from "./directory-model";
import type { DirectoryGroup, GroupNode, LeafRef, Stop } from "./directory-model";
import { PointLink, QuestLink, placeOf } from "./QuestDetails";
import { useQuestsQuery } from "./use-quests";
import type { Category } from "./quest-catalog";

/** Extra URL keys of the directory: top group, sub-group, and the selected reading position. */
export const DIRECTORY_KEYS = ["qg", "qs", "qsel"] as const;

function WikiMark() {
  return (
    <sup className="wiki-mark" title="Wiki 定名：非游戏原文">
      <span aria-hidden="true">Wiki</span>
      <span className="visually-hidden">（Wiki 定名）</span>
    </sup>
  );
}

/** A group label; Wiki-named ones carry the mark, extra identity goes in small text. */
function NodeLabel({
  node,
  position,
  detail = true,
}: {
  node: GroupNode;
  position: number;
  detail?: boolean;
}) {
  const name = nodeName(node, position);
  return (
    <>
      {name.text}
      {name.wikiNamed && <WikiMark />}
      {detail && name.detail && <small className="quest-node-detail">{name.detail}</small>}
    </>
  );
}

type Choice = {
  id: string;
  text: ReactNode;
  plain: string;
  count: number;
  pressed: boolean;
  pick: () => void;
};

/**
 * A row of choices (chapters, sections, classes…). Desktop shows them all and wraps; on a
 * narrow screen only the current one shows, a toggle opens the list, and picking closes it.
 */
function Picker({ label, choices }: { label: string; choices: Choice[] }) {
  const [open, setOpen] = useState(false);
  const current = choices.find((choice) => choice.pressed) ?? choices[0];
  return (
    <div className="quest-picker" data-open={open}>
      <button
        type="button"
        className="quest-picker-toggle"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {label}：{current.plain}（{open ? "收起" : "展开选择"}）
      </button>
      <div className="quest-picker-list" role="group" aria-label={label}>
        {choices.map((choice) => (
          <button
            key={choice.id}
            id={choice.id}
            type="button"
            className="quest-category quest-choice"
            aria-pressed={choice.pressed}
            onClick={() => {
              setOpen(false);
              choice.pick();
            }}
          >
            {choice.text}
            <small className="quest-choice-count">{choice.count}</small>
          </button>
        ))}
      </div>
    </div>
  );
}

function StopRow({
  stop,
  quest,
  selected,
  showPurpose,
  select,
}: {
  stop: { key: string; member: Member };
  quest: QuestIndexRow | undefined;
  selected: boolean;
  showPurpose: boolean;
  select: () => void;
}) {
  const { member } = stop;
  const activity = activityLine(member);
  return (
    <li className="quest-stop-item">
      <button
        type="button"
        id={`quest-stop-${stop.key}`}
        className="quest-stop"
        data-quest-id={member.questId}
        data-stop={stop.key}
        aria-pressed={selected}
        onClick={select}
      >
        <span className="game-name">{quest?.name ?? `任务 #${member.questId}`}</span>
        <small>
          #{member.questId}
          {member.role === "followUp" && " · 直接后续"}
          {!quest && " · 资料包里没有此任务的定义"}
        </small>
        {activity && (
          <small className="quest-activity">
            活跃标题：{activity.title} · 活跃值 {activity.value} · 随机权重（原值）{" "}
            {activity.weight}
          </small>
        )}
        {showPurpose && quest?.purpose.state === "present" && (
          <span className="quest-purpose">{quest.purpose.value}</span>
        )}
      </button>
    </li>
  );
}

export function QuestDirectory({
  category,
  catalog,
  quests,
  hits,
  search,
  params,
  update,
  showPurpose,
}: {
  category: Category;
  catalog: CatalogsRow | undefined;
  quests: ReadonlyMap<number, QuestIndexRow>;
  /** Quest ids the current search matched; null while browsing. */
  hits: ReadonlySet<number> | null;
  search: { groups: DirectoryGroup[]; rows: number } | null;
  params: URLSearchParams;
  update: Update;
  showPurpose: boolean;
}) {
  const stops = useMemo(() => (catalog ? stopsOf(catalog) : []), [catalog]);
  const leaves = useMemo(() => (catalog ? leavesOf(catalog) : []), [catalog]);
  const selected = parseStopKey(params.get("qsel"));
  const selectedKey = selected ? stopKey(selected.path, selected.questId) : null;
  const around = selectedKey ? neighbours(stops, selectedKey) : undefined;
  const reveal = useRef<string | null>(null);
  useEffect(() => {
    if (!reveal.current || reveal.current !== selectedKey) return;
    reveal.current = null;
    document
      .getElementById(`quest-stop-${selectedKey}`)
      ?.scrollIntoView({ block: "center" });
  });

  if (!catalog)
    return (
      <Empty title="此资料包没有该大类的目录">
        「{category.label}」没有目录资料，不显示成员，也不等于没有任务。
      </Empty>
    );

  const place = (stop: Stop) => ({
    qg: String(stop.groupIndex),
    qs: stop.childIndex === null ? null : String(stop.childIndex),
    qsel: stop.key,
  });
  // 阅读顺序 (reading order). A neighbour the search does not match clears the search, so the
  // whole chapter shows; that step is a history entry, and Back brings the search back.
  const go = (target: Stop) => {
    reveal.current = target.key;
    if (!hits || hits.has(target.questId)) update(place(target));
    else update({ ...place(target), qq: null, qpage: null }, true);
  };
  const choose = (stop: { key: string; groupIndex: number; childIndex: number | null }) =>
    update(
      {
        qg: String(stop.groupIndex),
        qs: stop.childIndex === null ? null : String(stop.childIndex),
        qsel: stop.key,
      },
      true,
    );
  const row = (stop: Stop) => (
    <StopRow
      key={stop.key}
      stop={stop}
      quest={quests.get(stop.questId)}
      selected={stop.key === selectedKey}
      showPurpose={showPurpose}
      select={() => choose(stop)}
    />
  );
  const stopOf = (leaf: LeafRef, member: Member): Stop => ({
    key: stopKey(leaf.path, member.questId),
    path: leaf.path,
    questId: member.questId,
    groupIndex: leaf.groupIndex,
    childIndex: leaf.childIndex,
    member,
  });

  const readingBar = around && (
    <div className="quest-reading" role="group" aria-label="阅读位置">
      <p className="quest-reading-now">
        <strong className="game-name">
          {quests.get(around.stop.questId)?.name ?? `任务 #${around.stop.questId}`}
        </strong>
        <small>
          #{around.stop.questId} ·{" "}
          {(() => {
            const leaf = leaves.find((entry) => entry.path === around.stop.path)!;
            return (
              <>
                <NodeLabel node={leaf.group} position={leaf.groupIndex + 1} detail={false} />
                {leaf.childIndex !== null && (
                  <>
                    {" › "}
                    <NodeLabel node={leaf.node} position={leaf.childIndex + 1} detail={false} />
                  </>
                )}
              </>
            );
          })()}
        </small>
      </p>
      <p className="quest-reading-note muted">上一项／下一项按目录阅读顺序，不是任务前置。</p>
      <div className="quest-reading-actions">
        <button
          type="button"
          id="quest-previous"
          className="button"
          disabled={!around.previous}
          onClick={() => around.previous && go(around.previous)}
        >
          上一项
          {around.previous && (
            <small>{quests.get(around.previous.questId)?.name ?? `#${around.previous.questId}`}</small>
          )}
        </button>
        <button
          type="button"
          id="quest-next"
          className="button"
          disabled={!around.next}
          onClick={() => around.next && go(around.next)}
        >
          下一项
          {around.next && (
            <small>{quests.get(around.next.questId)?.name ?? `#${around.next.questId}`}</small>
          )}
        </button>
        <QuestLink
          id={around.stop.questId}
          categoryKey={category.key}
          place={placeOf(around.stop)}
          update={update}
          fromList
          className="button quest-open-detail"
          elementId="quest-open-detail"
        >
          查看任务详情
        </QuestLink>
        <button
          type="button"
          id="quest-clear-selection"
          className="button"
          onClick={() => update({ qsel: null })}
        >
          取消选择
        </button>
      </div>
    </div>
  );

  // —— Search: every hit, grouped by the directory, never paged ——
  if (search) {
    return (
      <div className="quest-directory" data-mode="search">
        {readingBar}
        <p className="quest-directory-note muted" role="status" id="quest-search-summary">
          按目录分组显示全部命中，不分页；每组计数等于其下命中的行数。
        </p>
        {search.groups.map((entry) => (
          <section
            key={entry.groupIndex}
            className="quest-group"
            data-group={entry.groupIndex}
            data-count={entry.count}
            aria-label={`${nodeName(entry.group, entry.groupIndex + 1).text}命中 ${entry.count}`}
          >
            <h3 className="quest-group-heading">
              <span>
                <NodeLabel node={entry.group} position={entry.groupIndex + 1} />
              </span>
              <span className="quest-count">命中 {entry.count}</span>
            </h3>
            {entry.sections.map((section) => (
              <div
                key={section.leaf.path}
                className="quest-section"
                data-section={section.leaf.path}
                data-count={section.members.length}
              >
                {section.leaf.childIndex !== null && (
                  <h4 className="quest-section-heading">
                    <span>
                      <NodeLabel
                        node={section.leaf.node}
                        position={section.leaf.childIndex + 1}
                      />
                    </span>
                    <span className="quest-count">命中 {section.members.length}</span>
                  </h4>
                )}
                <ol className="quest-stops">
                  {section.members.map((member) => row(stopOf(section.leaf, member)))}
                </ol>
              </div>
            ))}
          </section>
        ))}
        {!search.groups.length && (
          <Empty title="没有匹配的任务">
            在「{category.label}」内调整任务名、编号、任务链成员名或奖励道具名后重试。
          </Empty>
        )}
      </div>
    );
  }

  // —— Browse: one group, one sub-group at a time ——
  const position = browsePosition(catalog, params.get("qg"), params.get("qs"));
  const group = catalog.groups[position.groupIndex];
  if (!group)
    return (
      <Empty title="此资料包没有该大类的目录">
        「{category.label}」的目录里没有成员，不等于没有任务。
      </Empty>
    );
  const leaf = leaves.find(
    (entry) =>
      entry.groupIndex === position.groupIndex && entry.childIndex === position.childIndex,
  )!;
  const groupWord = kindWord[group.kind];
  const groupChoices: Choice[] = catalog.groups.map((entry, index) => ({
    id: `quest-group-${index}`,
    text: <NodeLabel node={entry} position={index + 1} detail={false} />,
    plain: nodeName(entry, index + 1).text,
    count: membersTotal(entry),
    pressed: index === position.groupIndex,
    pick: () => update({ qg: String(index), qs: null, qsel: null }),
  }));
  const leafChoices: Choice[] = group.children.map((child, index) => ({
    id: `quest-leaf-${position.groupIndex}.${index}`,
    text: <NodeLabel node={child} position={index + 1} detail={false} />,
    plain: nodeName(child, index + 1).text,
    count: child.members.length,
    pressed: index === position.childIndex,
    pick: () => update({ qs: String(index), qsel: null }),
  }));
  const unresolved = leaf.node.unresolvedQuestIds.length;
  return (
    <div className="quest-directory" data-mode="browse">
      {catalog.groups.length > 1 && <Picker label={groupWord} choices={groupChoices} />}
      {leafChoices.length > 0 && (
        <Picker label={kindWord[group.children[0].kind]} choices={leafChoices} />
      )}
      {readingBar}
      <section
        className="quest-group"
        data-group={position.groupIndex}
        data-section={leaf.path}
        aria-label="当前目录位置"
      >
        <h3 className="quest-group-heading">
          <span>
            <NodeLabel node={group} position={position.groupIndex + 1} />
            {leaf.childIndex !== null && (
              <>
                {" › "}
                <NodeLabel node={leaf.node} position={leaf.childIndex + 1} />
              </>
            )}
          </span>
          <span className="quest-count">成员 {leaf.members.length}</span>
        </h3>
        {unresolved > 0 && (
          <p className="quest-unresolved muted">
            这里有 {unresolved} 个编号在资料包里没有对应任务：它们不是成员，也不能说是已删除。
          </p>
        )}
        <ol className="quest-stops" aria-label={`${category.label}任务，阅读顺序`}>
          {leaf.members.map((member) => row(stopOf(leaf, member)))}
        </ol>
        {!leaf.members.length && !unresolved && (
          <Empty title="这个分组没有成员资料">目录里没有列出任务，不等于没有这类任务。</Empty>
        )}
      </section>
    </div>
  );
}

const PAGER = "q";
const SIZES = [10, 20, 40];

/** 觉醒1／觉醒2／超能点数: point missions (their own identity, not QUEST), name search, paged. */
export function PointMissionList({
  category,
  query,
  params,
  update,
}: {
  category: Category;
  query: string;
  params: URLSearchParams;
  update: Update;
}) {
  const data = useQuestsQuery("points", async (source) => ({
    rows: await source.all("pointMissions"),
    items: await source.all("items"),
  }));
  const names = useMemo(
    () => (data.status === "ready" ? new Map(data.value.items.map((item) => [item.id, item.name])) : new Map<number, string>()),
    [data],
  );
  const found = useMemo(
    () => (data.status === "ready" ? searchPointMissions(data.value.rows, category.id, query) : []),
    [data, category.id, query],
  );
  if (data.status === "error")
    return (
      <Empty title="任务资料加载失败" error action={<Retry onClick={data.retry} />}>
        {data.error}
      </Empty>
    );
  if (data.status !== "ready") return <Loading />;
  const page = pageState(params, found.length, PAGER, SIZES);
  return (
    <>
      <p className="quest-directory-note muted">
        点数任务不是普通任务：只有名称、说明、目标和奖励点数，与同名普通任务分开。
      </p>
      <ol className="quest-results" aria-label={`${category.label}点数任务`}>
        {found.slice(page.start, page.start + page.size).map((row) => (
          <li
            key={row.id}
            id={`quest-point-${row.id}`}
            data-point-id={row.id}
            className="quest-result quest-point"
          >
            <PointLink
              id={row.id}
              categoryKey={category.key}
              update={update}
              fromList
              className="game-name quest-link"
              elementId={`quest-point-link-${row.id}`}
            >
              {row.name}
            </PointLink>
            <small>
              来源 {row.source} 第 {row.rowId} 行
              {row.page !== null && ` · 第 ${row.page} 页`}
            </small>
            <strong className="quest-points">奖励点数 {row.rewardPoints}</strong>
            {row.description.state === "present" && (
              <p className="quest-purpose">{row.description.value}</p>
            )}
            {row.goals.length > 0 && (
              <ul className="quest-goals" aria-label="目标">
                {row.goals.map((goal) => (
                  <li key={goal.slot}>{pointGoalText(goal, names)}</li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ol>
      {!found.length &&
        (category.memberCount === 0 ? (
          <Empty title="此资料包没有该大类的点数任务">
            不显示成零个结果；资料包里这个大类没有成员。
          </Empty>
        ) : (
          <Empty title="没有匹配的点数任务">在「{category.label}」内调整任务名后重试。</Empty>
        ))}
      <Pager
        total={found.length}
        params={params}
        update={update}
        prefix={PAGER}
        sizes={SIZES}
        label="任务"
      />
    </>
  );
}

/** 活跃宝箱: each level band × 50／100／150／200, straight from RG_DAILY_REWARD rows. */
export function ActiveChests() {
  const data = useQuestsQuery("chests", async (source) => ({
    chests: await source.all("activeChests"),
    items: await source.all("items"),
  }));
  const names = useMemo(
    () => (data.status === "ready" ? new Map(data.value.items.map((item) => [item.id, item.name])) : new Map<number, string>()),
    [data],
  );
  if (data.status === "error")
    return (
      <Empty title="活跃宝箱资料加载失败" error action={<Retry onClick={data.retry} />}>
        {data.error}
      </Empty>
    );
  if (data.status !== "ready") return null;
  // No chest rows means the package does not carry them: the section stays hidden.
  if (!data.value.chests.length) return null;
  return (
    <section className="quest-chests" aria-label="活跃宝箱">
      <h3 className="quest-group-heading">
        <span>活跃宝箱</span>
        <span className="quest-count">{data.value.chests.length} 个等级段</span>
      </h3>
      <p className="quest-directory-note muted">
        每个等级段的 50／100／150／200 活跃度宝箱，来自奖励配置原值。
      </p>
      <div className="quest-chest-bands">
        {data.value.chests.map((chest) => (
          <article key={chest.id} className="quest-chest" data-chest={chest.id}>
            <h4>
              {levelBandText(chest.levelBand)}
              <small className="quest-node-detail">IsULV 原值 {chest.levelBand.isUlvRaw}</small>
            </h4>
            <dl>
              {chest.boxes.map((box) => {
                const lines = chestLines(box, names);
                return (
                  <div key={box.threshold} data-threshold={box.threshold}>
                    <dt>活跃度 {box.threshold}</dt>
                    <dd>
                      {lines.length ? (
                        <ul>
                          {lines.map((line, at) => (
                            <li key={at}>{line}</li>
                          ))}
                        </ul>
                      ) : (
                        "没有配置内容"
                      )}
                    </dd>
                  </div>
                );
              })}
            </dl>
          </article>
        ))}
      </div>
    </section>
  );
}
