import { useEffect, useMemo, useRef } from "react";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { Button, Disclosure, DisclosurePanel, Heading, ToggleButton } from "react-aria-components";
import { ChevronDown, ChevronRight } from "lucide-react";
import type {
  ActiveChestsRow,
  CatalogsRow,
  Group,
  Member,
  QuestIndexRow,
} from "../../contracts/quests-v1/types.d.ts";
import { Empty, Loading, Retry } from "../components";
import { ListField } from "../ListChrome";
import type { Update } from "../navigation";
import {
  CHESTS_GROUP,
  activityLine,
  browsePosition,
  cardsOf,
  chestRows,
  kindWord,
  leavesOf,
  nodeName,
  openCards,
  parseStopKey,
  pointGoalText,
  searchPointMissions,
  stopKey,
  toggleCard,
} from "./directory-model";
import type { DirectoryGroup, GroupNode, LeafRef, Stop } from "./directory-model";
import { DASH, levelBandText, restoreLineBreaks } from "./quest-display-model";
import { QuestLink, placeOf } from "./QuestDetails";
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

/** The small label in front of a chip row: 章, 种类… (the activity kind is just 种类). */
const chipLabel = (kind: Group["kind"]) => (kind === "activityKind" ? "种类" : kindWord[kind]);

/** Chapter／kind chips: they live in the page head (portal into `slot`), with a small label, no counts. */
function Chips({
  label,
  slot,
  choices,
}: {
  label: string;
  slot: HTMLElement | null;
  choices: {
    id: string;
    text: ReactNode;
    pressed: boolean;
    pick: () => void;
  }[];
}) {
  if (!slot) return null;
  return createPortal(
    <ListField label={label}>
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
          </ToggleButton>
        ))}
      </ScrollRow>
    </ListField>,
    slot,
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
        <small className="quest-stop-id">{stop.questId}</small>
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
  chipSlot,
}: {
  category: Category;
  catalog: CatalogsRow | undefined;
  quests: ReadonlyMap<number, QuestIndexRow>;
  search: { groups: DirectoryGroup[]; rows: number } | null;
  params: URLSearchParams;
  update: Update;
  /** The head's slot the chapter／kind chips are rendered into. */
  chipSlot: HTMLElement | null;
}) {
  const leaves = useMemo(() => (catalog ? leavesOf(catalog) : []), [catalog]);
  // 活跃 has a fourth chip, 活跃度宝箱: its own screen, not mixed with the three quest pools.
  const chestData = useQuestsQuery(
    "chests",
    async (source) => ({
      chests: await source.all("activeChests"),
      items: await source.all("items"),
    }),
    category.key === "activity",
  );
  const stopOf =(leaf: LeafRef, member: Member): Stop => ({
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
        <p className="items-count">共 {search.rows.toLocaleString("zh-CN")} 条</p>
        {search.groups.flatMap((entry) =>
          entry.sections.map((section) => {
            const group = nodeName(entry.group, entry.groupIndex + 1).text;
            const sectionName =
              section.leaf.childIndex === null
                ? null
                : nodeName(section.leaf.node, section.leaf.childIndex + 1).text;
            const title = sectionName === null ? group : `${group} › ${sectionName}`;
            return (
              <section
                key={section.leaf.path}
                className="quest-hits"
                data-section={section.leaf.path}
                data-count={section.members.length}
                aria-label={title}
              >
                <h3 className="quest-hits-heading">
                  {sectionName === null ? (
                    <span className="quest-hits-section">{group}</span>
                  ) : (
                    <>
                      <span className="quest-hits-group">{group}</span>
                      <ChevronRight className="quest-hits-arrow" aria-hidden="true" />
                      <span className="quest-hits-section">{sectionName}</span>
                    </>
                  )}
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
  if (category.key === "activity" && params.get("qg") === CHESTS_GROUP) {
    if (chestData.status === "error")
      return (
        <Empty title="活跃宝箱资料加载失败" error action={<Retry onClick={chestData.retry} />}>
          {chestData.error}
        </Empty>
      );
    if (chestData.status === "loading" || chestData.status === "idle") return <Loading />;
  }
  const chests = chestData.status === "ready" ? chestData.value.chests : [];
  // The chest chip exists only when the package carries chest rows; without them `qg=chests` is
  // just an unknown chapter and the first group opens.
  const hasChests = category.key === "activity" && chests.length > 0;
  const onChests = hasChests && params.get("qg") === CHESTS_GROUP;
  const groupChoices = catalog.groups.map((entry, index) => ({
    id: `quest-group-${index}`,
    text: <NodeLabel node={entry} position={index + 1} detail={false} />,
    pressed: !onChests && index === groupIndex,
    pick: () => update({ qg: String(index), qs: null, qsel: null, qopen: null }),
  }));
  if (hasChests)
    groupChoices.push({
      id: "quest-group-chests",
      text: <>活跃度宝箱</>,
      pressed: onChests,
      pick: () => update({ qg: CHESTS_GROUP, qs: null, qsel: null, qopen: null }),
    });
  // 计数行：「7 节 · 50 条」「78 段 · 141 条」；没有折叠卡的分组写「共 N 条」，宝箱屏写「N 段」。
  const unit = (node: GroupNode) =>
    node.kind === "section" ? "节" : node.kind === "levelBand" ? "段" : "组";
  const total = cards.reduce((sum, card) => sum + card.members.length, 0);
  const countLine = onChests
    ? `${chests.length.toLocaleString("zh-CN")} 段`
    : direct
      ? `共 ${direct.members.length.toLocaleString("zh-CN")} 条`
      : `${cards.length.toLocaleString("zh-CN")} ${cards[0] ? unit(cards[0].node) : "段"} · ${total.toLocaleString("zh-CN")} 条`;
  return (
    <div className="quest-directory" data-mode="browse" data-screen={onChests ? "chests" : undefined}>
      {/* 只有一个「任务链顺序」时没有可选的东西，不画芯片；其余分组（路线、召唤兽、圣物…）总要写出名字。 */}
      {(catalog.groups.length > 1 || group.kind !== "chain" || hasChests) && (
        <Chips label={chipLabel(group.kind)} slot={chipSlot} choices={groupChoices} />
      )}
      <p className="items-count">{countLine}</p>
      {onChests && (
        <ChestScreen
          chests={chests}
          items={chestData.status === "ready" ? chestData.value.items : []}
          params={params}
          update={update}
        />
      )}
      {!onChests && direct && direct.members.length > 0 && rows(direct, direct.members)}
      {!onChests && !direct && cards.length === 0 && <Empty title="—" />}
      {(onChests ? [] : cards).map((card) => {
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
                <span className="quest-card-title">
                  <NodeLabel node={card.node} position={(card.childIndex ?? 0) + 1} />
                </span>
                <span className="quest-count">{card.members.length} 条</span>
                <ChevronDown className="quest-card-chevron" aria-hidden="true" />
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

/**
 * 觉醒1／觉醒2／超能点数: point missions as cards (their own identity, not QUEST). Each card carries
 * name, 说明, 目标 and 奖励点数 and nothing else: there is no detail page. Name search only; the
 * largest category has a few dozen cards, so there is no paging.
 */
export function PointMissionList({ category, query }: { category: Category; query: string }) {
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
  if (!found.length)
    return <Empty title={category.memberCount === 0 ? DASH : "没有匹配的点数任务"} />;
  return (
    <>
    <p className="items-count">共 {found.length.toLocaleString("zh-CN")} 条</p>
    <ol className="quest-point-cards" aria-label={`${category.label}点数任务`}>
      {found.map((row) => {
        const description =
          row.description.state === "present" && row.description.value.trim() !== ""
            ? restoreLineBreaks(row.description.value).trimEnd()
            : null;
        return (
          <li
            key={row.id}
            id={`quest-point-${row.id}`}
            data-point-id={row.id}
            className="quest-point-card"
          >
            <h3 className="game-name">{row.name}</h3>
            <dl className="quest-rows">
              {description && (
                <div className="quest-row">
                  <dt>说明</dt>
                  <dd>{description}</dd>
                </div>
              )}
              {row.goals.length > 0 && (
                <div className="quest-row">
                  <dt>目标</dt>
                  <dd>
                    {row.goals.map((goal) => (
                      <span key={goal.slot}>{pointGoalText(goal, names)}</span>
                    ))}
                  </dd>
                </div>
              )}
              <div className="quest-row">
                <dt>奖励点数</dt>
                <dd>{row.rewardPoints}</dd>
              </div>
            </dl>
          </li>
        );
      })}
    </ol>
    </>
  );
}

/**
 * 活跃度宝箱: one folded card per level band, four boxes (50／100／150／200) in each, straight
 * from the RG_DAILY_REWARD rows. Which cards are open lives in `qopen`, like every other card.
 */
function ChestScreen({
  chests,
  items,
  params,
  update,
}: {
  chests: ActiveChestsRow[];
  items: { id: number; name: string }[];
  params: URLSearchParams;
  update: Update;
}) {
  const names = useMemo(() => new Map(items.map((item) => [item.id, item.name])), [items]);
  const cards = chests.map((chest) => ({ path: String(chest.id), chest }));
  const open = openCards(params.get("qopen"), cards, null);
  return (
    <div className="quest-chests">
      {cards.map(({ path, chest }) => {
        const expanded = open.has(path);
        return (
          <Disclosure
            key={path}
            className="quest-card"
            data-section={`chest-${path}`}
            data-chest={chest.id}
            isExpanded={expanded}
            onExpandedChange={(next) => update({ qopen: toggleCard(open, cards, path, next) })}
          >
            <Heading level={3} className="quest-card-heading">
              <Button slot="trigger" id={`quest-chest-card-${path}`} className="quest-card-trigger">
                <span className="quest-card-title">{levelBandText(chest.levelBand)}</span>
                <ChevronDown className="quest-card-chevron" aria-hidden="true" />
              </Button>
            </Heading>
            <DisclosurePanel className="quest-card-panel">
              {expanded && (
                <div className="quest-chest-boxes">
                  {chest.boxes.map((box) => (
                    <section
                      key={box.threshold}
                      className="quest-chest-box"
                      data-threshold={box.threshold}
                      aria-label={`活跃度 ${box.threshold}`}
                    >
                      <h4>活跃度 {box.threshold}</h4>
                      <dl className="quest-rows">
                        {chestRows(box, names).map((row) => (
                          <div className="quest-row" key={row.label}>
                            <dt>{row.label}</dt>
                            <dd>
                              {row.values.map((value, at) => (
                                <span key={at}>{value}</span>
                              ))}
                            </dd>
                          </div>
                        ))}
                      </dl>
                    </section>
                  ))}
                </div>
              )}
            </DisclosurePanel>
          </Disclosure>
        );
      })}
    </div>
  );
}
