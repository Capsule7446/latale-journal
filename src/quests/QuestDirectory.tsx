import { useEffect, useMemo, useRef } from "react";
import type { ReactNode } from "react";
import { Button, Disclosure, DisclosurePanel, Heading, ToggleButton } from "react-aria-components";
import { ChevronRight } from "lucide-react";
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
  cardsOf,
  chestLines,
  kindWord,
  leavesOf,
  levelBandText,
  membersTotal,
  nodeName,
  openCards,
  parseStopKey,
  pointGoalText,
  searchPointMissions,
  stopKey,
  toggleCard,
} from "./directory-model";
import type { DirectoryGroup, GroupNode, LeafRef, Stop } from "./directory-model";
import { PointLink, QuestLink, placeOf } from "./QuestDetails";
import { useQuestsQuery } from "./use-quests";
import type { Category } from "./quest-catalog";

/**
 * Extra URL keys of the directory: the chapter (`qg`), the folded cards that are open (`qopen`),
 * and the position a detail was opened from (`qs`, `qsel`; the detail's 上一项／下一项 read them).
 */
export const DIRECTORY_KEYS = ["qg", "qs", "qsel", "qopen"] as const;

/** A group label; extra identity the label cannot carry (applicable classes) goes in small text. */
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
      {detail && name.detail && <small className="quest-node-detail">{name.detail}</small>}
    </>
  );
}

/**
 * A single row that scrolls sideways when it is wider than the screen (the category bar and the
 * chapter chips). The pressed child is brought to the middle whenever the selection changes.
 */
export function ScrollRow({
  label,
  className,
  selectedKey,
  children,
}: {
  label: string;
  className: string;
  selectedKey: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const row = ref.current;
    const current = row?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!row || !current || row.scrollWidth <= row.clientWidth) return;
    const left = current.offsetLeft - (row.clientWidth - current.offsetWidth) / 2;
    row.scrollTo({ left: Math.max(0, left) });
  }, [selectedKey]);
  return (
    <div ref={ref} className={`quest-scroll ${className}`} role="group" aria-label={label}>
      {children}
    </div>
  );
}

function Chips({
  label,
  choices,
}: {
  label: string;
  choices: { id: string; text: ReactNode; count: number; pressed: boolean; pick: () => void }[];
}) {
  return (
    <ScrollRow
      label={label}
      className="quest-chips"
      selectedKey={String(choices.findIndex((choice) => choice.pressed))}
    >
      {choices.map((choice) => (
        <ToggleButton
          key={choice.id}
          id={choice.id}
          className="quest-chip"
          isSelected={choice.pressed}
          onChange={() => choice.pick()}
        >
          {choice.text}
          <small className="quest-chip-count">{choice.count}</small>
        </ToggleButton>
      ))}
    </ScrollRow>
  );
}

/** One quest row: name and number only (活跃 rows add the two raw values). Click opens the detail. */
function StopRow({
  stop,
  quest,
  category,
  update,
}: {
  stop: Stop;
  quest: QuestIndexRow | undefined;
  category: Category;
  update: Update;
}) {
  const activity = activityLine(stop.member);
  return (
    <li className="quest-stop-item">
      <QuestLink
        id={stop.questId}
        categoryKey={category.key}
        place={placeOf(stop)}
        update={update}
        fromList
        className="quest-stop"
        elementId={`quest-stop-${stop.key}`}
      >
        <span className="game-name">{quest?.name ?? "—"}</span>
        {activity && (
          <small className="quest-activity">
            活跃值 {activity.value} · 随机权重 {activity.weight}
          </small>
        )}
        <small className="quest-stop-id">#{stop.questId}</small>
      </QuestLink>
    </li>
  );
}

export function QuestDirectory({
  category,
  catalog,
  quests,
  search,
  params,
  update,
}: {
  category: Category;
  catalog: CatalogsRow | undefined;
  quests: ReadonlyMap<number, QuestIndexRow>;
  search: { groups: DirectoryGroup[]; rows: number } | null;
  params: URLSearchParams;
  update: Update;
}) {
  const leaves = useMemo(() => (catalog ? leavesOf(catalog) : []), [catalog]);
  const stopOf = (leaf: LeafRef, member: Member): Stop => ({
    key: stopKey(leaf.path, member.questId),
    path: leaf.path,
    questId: member.questId,
    groupIndex: leaf.groupIndex,
    childIndex: leaf.childIndex,
    member,
  });
  const rows = (leaf: LeafRef, members: Member[]) => (
    <ol className="quest-stops" aria-label={`${category.label}任务`}>
      {members.map((member) => (
        <StopRow
          key={member.questId}
          stop={stopOf(leaf, member)}
          quest={quests.get(member.questId)}
          category={category}
          update={update}
        />
      ))}
    </ol>
  );

  if (!catalog) return <Empty title="—" />;

  // —— Search: every hit, grouped as 章 › 小节, never paged ——
  if (search) {
    return (
      <div className="quest-directory" data-mode="search">
        {search.groups.flatMap((entry) =>
          entry.sections.map((section) => {
            const group = nodeName(entry.group, entry.groupIndex + 1).text;
            const title =
              section.leaf.childIndex === null
                ? group
                : `${group} › ${nodeName(section.leaf.node, section.leaf.childIndex + 1).text}`;
            return (
              <section
                key={section.leaf.path}
                className="quest-hits"
                data-section={section.leaf.path}
                data-count={section.members.length}
                aria-label={title}
              >
                <h3 className="quest-hits-heading">
                  <span>{title}</span>
                  <span className="quest-count">命中 {section.members.length}</span>
                </h3>
                {rows(section.leaf, section.members)}
              </section>
            );
          }),
        )}
        {!search.groups.length && <Empty title="没有匹配的任务" />}
      </div>
    );
  }

  // —— Browse: chapter chips, then folded cards (小节 / 等级段) ——
  const { groupIndex } = browsePosition(catalog, params.get("qg"), null);
  const group = catalog.groups[groupIndex];
  if (!group) return <Empty title="—" />;
  // A group without sub-groups is its own leaf: its rows are listed directly, no card.
  const direct = group.children.length === 0 ? leaves.find((leaf) => leaf.groupIndex === groupIndex) : undefined;
  const cards = direct ? [] : cardsOf(catalog, groupIndex);
  const selected = parseStopKey(params.get("qsel"));
  const open = openCards(params.get("qopen"), cards, selected ? selected.path : null);
  const groupChoices = catalog.groups.map((entry, index) => ({
    id: `quest-group-${index}`,
    text: <NodeLabel node={entry} position={index + 1} detail={false} />,
    count: membersTotal(entry),
    pressed: index === groupIndex,
    pick: () => update({ qg: String(index), qs: null, qsel: null, qopen: null }),
  }));
  return (
    <div className="quest-directory" data-mode="browse">
      {/* 只有一个「任务链顺序」时没有可选的东西，不画芯片；其余分组（路线、召唤兽、圣物…）总要写出名字。 */}
      {(catalog.groups.length > 1 || group.kind !== "chain") && (
        <Chips label={kindWord[group.kind]} choices={groupChoices} />
      )}
      {direct && direct.members.length > 0 && rows(direct, direct.members)}
      {!direct && cards.length === 0 && <Empty title="—" />}
      {cards.map((card) => {
        const expanded = open.has(card.path);
        return (
          <Disclosure
            key={card.path}
            className="quest-card"
            data-section={card.path}
            isExpanded={expanded}
            onExpandedChange={(next) => update({ qopen: toggleCard(open, cards, card.path, next) })}
          >
            <Heading level={3} className="quest-card-heading">
              <Button slot="trigger" id={`quest-card-${card.path}`} className="quest-card-trigger">
                <ChevronRight className="quest-card-chevron" aria-hidden="true" />
                <span className="quest-card-title">
                  <NodeLabel node={card.node} position={(card.childIndex ?? 0) + 1} />
                </span>
                <span className="quest-count">{card.members.length}</span>
              </Button>
            </Heading>
            <DisclosurePanel className="quest-card-panel">
              {expanded && rows(card, card.members)}
            </DisclosurePanel>
          </Disclosure>
        );
      })}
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
