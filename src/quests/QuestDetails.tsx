import { useEffect, useMemo, useRef } from "react";
import type { MouseEvent, ReactNode, RefObject } from "react";
import { ArrowLeft, ArrowRight, ChevronDown, ChevronRight, PackageOpen } from "lucide-react";
import { Dialog, Modal, ModalOverlay } from "react-aria-components";
import { GameIcon } from "../icons/GameIcon";
import type { QuestIndexRow } from "../../contracts/quests-v1/types.d.ts";
import { Empty, Loading, Retry } from "../components";
import { markOrigin, originOf } from "../navigation";
import type { Update } from "../navigation";
import { viewPatch } from "../beauty";
import { CategoryName } from "./CategoryName";
import { isDirectory } from "./quest-catalog";
import type { Category } from "./quest-catalog";
import { neighbours, parseStopKey, stopKey, stopsOf } from "./directory-model";
import type { Stop } from "./directory-model";
import {
  DASH,
  activityPlacements,
  basicSection,
  chainLayers,
  conditionsSection,
  consumptionSection,
  detailCategory,
  dungeonsSection,
  goalsSection,
  pointView,
  rewardTiers,
  submissionSection,
  successorViews,
} from "./quest-display-model";
import type { Lookup, Piece, Row, Section, TierView } from "./quest-display-model";
import { QuestChain } from "./QuestChain";
import { useQuestsQuery } from "./use-quests";

/** URL keys the detail views add to the quests page (all removed when leaving the area). */
export const DETAIL_KEYS = ["quest", "qpoint", "qchain"] as const;
const CLEAR_DETAIL = { quest: null, qpoint: null, qchain: null };

export const positiveId = (value: string | null) =>
  value !== null && /^[1-9]\d{0,11}$/.test(value) ? Number(value) : null;

const plainClick = (event: MouseEvent) =>
  event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;

/**
 * Remembers that this history entry was opened straight from a list, so 「返回列表」 can use the
 * browser's own back (which restores the list's page, search and scroll) instead of pushing a
 * new list entry.
 */
export function markFromList() {
  history.replaceState(
    { ...history.state, journal: { ...history.state?.journal, fromList: true } },
    "",
    location.href,
  );
}

/**
 * Where a directory reading position sits: the same URL keys the directory uses (`qg`, `qs`,
 * `qsel`), so 上一项／下一项 here and in the directory are one model and Back lines up.
 */
export type Place = { qg: string; qs: string | null; qsel: string };
export const placeOf = (stop: Stop): Place => ({
  qg: String(stop.groupIndex),
  qs: stop.childIndex === null ? null : String(stop.childIndex),
  qsel: stop.key,
});

export const questHref = (id: number, categoryKey: string, place?: Place) =>
  `?area=quests&qcat=${categoryKey}&quest=${id}${
    place
      ? `&qg=${place.qg}${place.qs !== null ? `&qs=${place.qs}` : ""}&qsel=${encodeURIComponent(place.qsel)}`
      : ""
  }`;

/** Link to a quest detail inside the quests area; modified clicks still open a new tab. */
export function QuestLink({
  id,
  categoryKey,
  place,
  update,
  fromList = false,
  className,
  elementId,
  children,
}: {
  id: number;
  categoryKey: string;
  place?: Place;
  update: Update;
  fromList?: boolean;
  className?: string;
  elementId?: string;
  children: ReactNode;
}) {
  return (
    <a
      id={elementId}
      className={className}
      href={questHref(id, categoryKey, place)}
      data-quest-id={id}
      onClick={(event) => {
        if (!plainClick(event)) return;
        event.preventDefault();
        // `qchain` is kept: walking a chain keeps the chain open.
        update(
          {
            quest: String(id),
            qpoint: null,
            qcat: categoryKey,
            // A selection that is not this quest would mislead the directory later.
            ...(place ? place : { qsel: null }),
          },
          true,
        );
        // The list stays where it is under the card; the card itself scrolls to its top.
        if (fromList) markFromList();
      }}
    >
      {children}
    </a>
  );
}

/** Link to a point-mission detail (觉醒1／觉醒2／超能点数 have their own identity). */
export function PointLink({
  id,
  categoryKey,
  update,
  fromList = false,
  className,
  elementId,
  children,
}: {
  id: number;
  categoryKey: string;
  update: Update;
  fromList?: boolean;
  className?: string;
  elementId?: string;
  children: ReactNode;
}) {
  return (
    <a
      id={elementId}
      className={className}
      href={`?area=quests&qcat=${categoryKey}&qpoint=${id}`}
      data-point-id={id}
      onClick={(event) => {
        if (!plainClick(event)) return;
        event.preventDefault();
        update({ qpoint: String(id), quest: null, qcat: categoryKey }, true);
        if (fromList) markFromList();
      }}
    >
      {children}
    </a>
  );
}

/* ---------------- shared rendering ---------------- */

type Links = {
  /** Link target of a quest piece: where it opens and with which category. */
  quest(id: number): { categoryKey: string } | null;
  /** Whether the items package has this item, i.e. whether its detail can be opened. */
  item(id: number): boolean;
  update: Update;
  params: URLSearchParams;
};

/**
 * 任务 → 道具详情（latale-journal#6）。Leaves the quests area: the quest page's own keys are cleared and
 * the browser history entry stays as it was, so Back returns to this quest, its scroll position and tab state.
 */
function ItemOpen({
  id,
  links,
  children,
}: {
  id: number;
  links: Links;
  children: ReactNode;
}) {
  return (
    <a
      className="quest-item-link"
      href={`?item=${id}`}
      data-item-open={id}
      onClick={(event) => {
        if (!plainClick(event)) return;
        event.preventDefault();
        links.update(viewPatch(links.params, { item: String(id) }), true);
        markOrigin("quest");
        window.scrollTo(0, 0);
      }}
    >
      {children}
    </a>
  );
}

function PieceView({ piece, links }: { piece: Piece; links: Links }) {
  if (piece.kind === "text") return <span className="game-text">{piece.text}</span>;
  if (piece.kind === "item")
    // A link only when both packages know the item; a missing target stays plain text.
    return (
      <span className="quest-item" data-item-id={piece.id}>
        <GameIcon
          target={{ kind: "item", id: piece.id }}
          placeholder={<PackageOpen />}
          unconnectedText="图标资料未接入"
          className="quest-item-icon"
          decorative
        />
        {piece.name !== null ? (
          links.item(piece.id) ? (
            <ItemOpen id={piece.id} links={links}>
              <span className="game-name">{piece.name}</span>
            </ItemOpen>
          ) : (
            <span className="game-name">{piece.name}</span>
          )
        ) : (
          <span className="muted">{DASH} #{piece.id}</span>
        )}
        {piece.count !== undefined && <span className="quest-count"> ×{piece.count}</span>}
      </span>
    );
  const target = piece.name !== null ? links.quest(piece.id) : null;
  if (target && piece.name !== null)
    return (
      <QuestLink id={piece.id} categoryKey={target.categoryKey} update={links.update}>
        <span className="game-name">{piece.name}</span>
      </QuestLink>
    );
  return <span className="muted">{DASH} #{piece.id}</span>;
}

function RowList({ rows, links }: { rows: Row[]; links: Links }) {
  return (
    <dl className="quest-rows">
      {rows.map((row, at) => (
        <div className="quest-row" key={`${row.label}-${at}`}>
          <dt>{row.label}</dt>
          <dd>
            <span className="quest-pieces">
              {row.pieces.map((piece, index) => (
                <span className="quest-piece" key={index}>
                  <PieceView piece={piece} links={links} />
                </span>
              ))}
            </span>
          </dd>
        </div>
      ))}
    </dl>
  );
}

function SectionView({ section, links }: { section: Section; links: Links }) {
  return (
    <section
      className="quest-block"
      data-section={section.key}
      aria-labelledby={`quest-section-${section.key}`}
    >
      <h3 id={`quest-section-${section.key}`}>{section.title}</h3>
      <RowList rows={section.rows} links={links} />
    </section>
  );
}

/**
 * Leaves the detail: back when this entry came straight from a list (the list underneath is the
 * one the reader left), else open the category list. An entry opened from an item (道具 → 任务)
 * goes back to that item and its tab instead.
 */
function leaveDetail(category: Category | undefined, update: Update) {
  if (originOf() === "item" || history.state?.journal?.fromList) history.back();
  else update({ ...CLEAR_DETAIL, ...(category ? { qcat: category.key } : {}) }, true);
}

/**
 * The card is the scroller (the page underneath is locked), so its scroll position lives with the
 * history entry: a new quest starts at the top, and coming back to an entry (浏览器后退，或从道具
 * 返回) scrolls the card to where the reader was, once the content is tall enough to get there.
 */
function useCardScroll(card: RefObject<HTMLElement | null>, key: string) {
  useEffect(() => {
    const el = card.current;
    if (!el) return;
    const saved: number = history.state?.journal?.cardScroll ?? 0;
    el.scrollTop = 0;
    let settled = saved <= 0;
    let frame = 0;
    let frames = 0;
    const settle = () => {
      settled = true;
    };
    const restore = () => {
      if (settled) return;
      if (el.scrollHeight - el.clientHeight >= saved - 1) {
        el.scrollTop = saved;
        settled = true;
      } else if (++frames < 180) frame = requestAnimationFrame(restore);
    };
    // The reader taking over the scroll ends the restore.
    for (const type of ["wheel", "touchstart", "keydown"] as const)
      el.addEventListener(type, settle, { once: true, passive: true });
    restore();
    let queued = 0;
    const save = () => {
      if (!settled || queued) return;
      queued = requestAnimationFrame(() => {
        queued = 0;
        history.replaceState(
          { ...history.state, journal: { ...history.state?.journal, cardScroll: el.scrollTop } },
          "",
          location.href,
        );
      });
    };
    el.addEventListener("scroll", save, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      cancelAnimationFrame(queued);
      el.removeEventListener("scroll", save);
      for (const type of ["wheel", "touchstart", "keydown"] as const)
        el.removeEventListener(type, settle);
    };
  }, [card, key]);
}

/**
 * The detail's container (评审记录第三十三节第 6 条): a 720px card over the list on desktop, a
 * full page on mobile (the same layer, styled full-bleed). 「返回」 sits top-left in both; Esc and
 * a click outside the card do the same thing. The list stays mounted underneath, so its page,
 * search, open cards and scroll are exactly as the reader left them.
 */
export function DetailModal({
  category,
  update,
  scrollKey,
  children,
}: {
  category: Category | undefined;
  update: Update;
  /** Changes when the detail shows another quest: the card scrolls back to its top. */
  scrollKey: string;
  children: ReactNode;
}) {
  const card = useRef<HTMLElement>(null);
  useCardScroll(card, scrollKey);
  const fromItem = originOf() === "item";
  return (
    <ModalOverlay
      className="quest-modal-overlay"
      isOpen
      isDismissable
      onOpenChange={(open) => {
        if (!open) leaveDetail(category, update);
      }}
    >
      <Modal className="quest-modal">
        <Dialog className="quest-dialog" aria-label="任务详情" ref={card}>
          <div className="quest-dialog-bar">
            <button
              type="button"
              className="button quest-back"
              id="quest-back"
              onClick={() => leaveDetail(category, update)}
            >
              <ArrowLeft aria-hidden="true" />
              {fromItem ? "返回道具" : "返回"}
            </button>
          </div>
          {children}
        </Dialog>
      </Modal>
    </ModalOverlay>
  );
}

/** 1–3 category tags in the header: plain labels, the page does not navigate from them. */
function CategoryTags({ owned }: { owned: Category[] }) {
  return (
    <p className="quest-tags">
      {owned.map((category) => (
        <span key={category.id} className="quest-tag">
          <CategoryName category={category} />
        </span>
      ))}
    </p>
  );
}

function TierBody({ tier, links }: { tier: TierView; links: Links }) {
  return tier.state === "resolved" && tier.rows.length ? (
    <RowList rows={tier.rows} links={links} />
  ) : (
    <p className="quest-dash">{DASH}</p>
  );
}

function useDetailTitle(title: string | undefined, key: string) {
  useEffect(() => {
    if (!title) return;
    const previous = document.title;
    document.title = `${title} · 任务 · 彩虹岛手札`;
    document.getElementById("quest-detail-title")?.focus({ preventScroll: true });
    return () => {
      document.title = previous;
    };
  }, [title, key]);
}

/* ---------------- quest detail ---------------- */

export function QuestDetails({
  id,
  params,
  update,
  categories,
  hasItem,
}: {
  id: number;
  params: URLSearchParams;
  update: Update;
  categories: Category[];
  hasItem?: (id: number) => boolean;
}) {
  const state = useQuestsQuery(`quest-detail:${id}`, async (source) => {
    const quest = await source.find("quests", id);
    if (!quest) return { quest: undefined } as const;
    const [index, items, chain, catalogs] = await Promise.all([
      source.all("questIndex"),
      source.all("items"),
      quest.chainId !== null ? source.find("chains", quest.chainId) : undefined,
      Promise.all(quest.categories.map((category) => source.find("catalogs", category))),
    ]);
    return { quest, index, items, chain, catalogs } as const;
  });
  const loaded = state.status === "ready" ? state.value : undefined;
  const ready = loaded?.quest ? loaded : undefined;

  const indexById = useMemo(
    () => new Map<number, QuestIndexRow>((ready?.index ?? []).map((row) => [row.id, row])),
    [ready?.index],
  );
  const lookup = useMemo<Lookup>(() => {
    const itemNames = new Map((ready?.items ?? []).map((item) => [item.id, item.name]));
    return {
      questName: (questId) => indexById.get(questId)?.name,
      itemName: (itemId) => itemNames.get(itemId),
    };
  }, [ready?.items, indexById]);

  const quest = ready?.quest;
  const category = quest && detailCategory(quest, categories, params.get("qcat"));
  const owned = quest ? categories.filter((row) => quest.categories.includes(row.id)) : [];
  const catalogOf = (categoryId: number | undefined) =>
    ready?.catalogs.find((row) => row?.id === categoryId);
  const links: Links = useMemo(
    () => ({
      update,
      params,
      item: (target) => hasItem?.(target) ?? false,
      quest: (target) => {
        const row = indexById.get(target);
        if (!row) return null;
        // Stay in the category being read when the target belongs to it, else its first one.
        const stay = category && row.categories.includes(category.id) ? category : undefined;
        const open =
          stay ?? categories.find((candidate) => row.categories.includes(candidate.id));
        return open ? { categoryKey: open.key } : null;
      },
    }),
    [indexById, category, categories, update, params, hasItem],
  );

  useDetailTitle(quest?.name, String(id));

  const chainOpen = params.get("qchain") === "1";
  const reveal = useRef(false);
  // After opening the chain, or after following a chain link, bring the current node into view.
  // (Not on back/forward: the browser position restore owns that.)
  useEffect(() => {
    if (!reveal.current || !chainOpen) return;
    const here = document.querySelector('[data-chain-current="true"]');
    if (!here) return;
    reveal.current = false;
    here.scrollIntoView({ block: "center" });
  });

  if (state.status === "unconnected") return <Empty title={DASH} />;
  if (state.status === "error")
    return (
      <Empty title="任务资料加载失败" error action={<Retry onClick={state.retry} />}>
        {state.error}
      </Empty>
    );
  if (!loaded) return <Loading />;
  if (!ready || !quest)
    return (
      <Empty title="这个资料包里没有此任务">
        编号 #{id} 不在当前资料包的任务里；这不表示它在游戏里不存在或已删除。
      </Empty>
    );

  const placements =
    category?.key === "activity" ? activityPlacements(catalogOf(category.id), id) : [];
  const sections = [
    basicSection(quest, placements),
    conditionsSection(quest, lookup),
    goalsSection(quest, lookup),
    consumptionSection(quest, lookup),
    dungeonsSection(quest),
    submissionSection(quest),
  ].filter((section): section is Section => section !== null);
  // Page order: 基础说明 → 领取条件与地点 → 完成目标 → 提交消耗 → 相关副本 → 提交方式 (above,
  // in this order) → 分档奖励 → 直接后续 → 任务链 (rendered below).
  const tiers = rewardTiers(quest, lookup);
  const successors = successorViews(quest, lookup);
  const chain = ready.chain;
  const layers = chain ? chainLayers(chain, id, lookup) : [];
  // 上一项／下一项 come from the directory model (#4): the reading order of this category's
  // catalog. `qsel` names the exact position when it points at this quest (a quest shared by
  // several groups sits in each); otherwise the first position of this quest decides.
  const browseCatalog = category && isDirectory(category) ? catalogOf(category.id) : undefined;
  const stops = browseCatalog ? stopsOf(browseCatalog) : [];
  const selected = parseStopKey(params.get("qsel"));
  const wanted = selected?.questId === id ? stopKey(selected.path, id) : null;
  const currentStop =
    stops.find((stop) => stop.key === wanted) ?? stops.find((stop) => stop.questId === id);
  const around = currentStop ? neighbours(stops, currentStop.key) : undefined;

  const stopLink = (stop: Stop | null | undefined, direction: "previous" | "next") => {
    if (!stop || !category) return null;
    const name = lookup.questName(stop.questId);
    const Icon = direction === "previous" ? ArrowLeft : ArrowRight;
    const label = direction === "previous" ? "上一项" : "下一项";
    return (
      <li className={`quest-neighbor quest-neighbor-${direction}`}>
        {name === undefined ? (
          <span className="muted">
            {label}：{DASH} #{stop.questId}
          </span>
        ) : (
          <QuestLink
            id={stop.questId}
            categoryKey={category.key}
            place={placeOf(stop)}
            update={update}
          >
            {direction === "previous" && <Icon aria-hidden="true" />}
            <span>
              <small>{label}</small>
              <span className="game-name">{name}</span>
            </span>
            {direction === "next" && <Icon aria-hidden="true" />}
          </QuestLink>
        )}
      </li>
    );
  };

  const setChain = (open: boolean) => {
    reveal.current = open;
    update({ qchain: open ? "1" : null });
  };

  return (
    <article className="quest-detail" data-quest-id={id} aria-labelledby="quest-detail-title">
      <header className="quest-detail-header">
        <small className="quest-detail-number">#{quest.id}</small>
        <h2 id="quest-detail-title" className="game-name" tabIndex={-1}>
          {quest.name}
        </h2>
        <CategoryTags owned={owned} />
      </header>
      {sections.map((section) => (
        <SectionView key={section.key} section={section} links={links} />
      ))}
      {tiers.length > 0 && (
        <section
          className="quest-block"
          data-section="rewards"
          aria-labelledby="quest-section-rewards"
        >
          <h3 id="quest-section-rewards">奖励</h3>
          {tiers.length === 1 ? (
            <div className="quest-tier" data-rank={tiers[0].rank} data-reward-id={tiers[0].rewardId}>
              <TierBody tier={tiers[0]} links={links} />
            </div>
          ) : (
            // Several tiers: one block each, titled 第 N 档; the tiers are never added together.
            tiers.map((tier) => (
              <section
                className="quest-tier"
                key={tier.rank}
                data-rank={tier.rank}
                data-reward-id={tier.rewardId}
                aria-labelledby={`quest-tier-${tier.rank}`}
              >
                <h4 id={`quest-tier-${tier.rank}`}>第 {tier.rank} 档</h4>
                <TierBody tier={tier} links={links} />
              </section>
            ))
          )}
        </section>
      )}
      {successors.length > 0 && (
        <section
          className="quest-block"
          data-section="successors"
          aria-labelledby="quest-section-successors"
        >
          <h3 id="quest-section-successors">直接后续</h3>
          <ul className="quest-successors">
            {successors.map((next) => {
              const target = next.linkable ? links.quest(next.questId) : null;
              return (
                <li key={next.questId} data-quest-id={next.questId}>
                  {target && next.name !== null ? (
                    <QuestLink id={next.questId} categoryKey={target.categoryKey} update={update}>
                      <span className="game-name">{next.name}</span>
                    </QuestLink>
                  ) : (
                    <span className="muted">{DASH}</span>
                  )}
                  <small className="muted"> #{next.questId}</small>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {chain && (
        <section
          className="quest-block"
          data-section="chain"
          aria-labelledby="quest-section-chain"
        >
          <h3 id="quest-section-chain" className="visually-hidden">
            任务链
          </h3>
          <button
            type="button"
            id="quest-chain-toggle"
            className="button quest-chain-toggle"
            aria-expanded={chainOpen}
            aria-controls="quest-chain-panel"
            onClick={() => setChain(!chainOpen)}
          >
            {chainOpen ? <ChevronDown aria-hidden="true" /> : <ChevronRight aria-hidden="true" />}
            查看任务链（{chain.nodes.length} 项）
          </button>
          {chainOpen && (
            <div
              id="quest-chain-panel"
              className="quest-chain"
              onClickCapture={(event) => {
                if (plainClick(event) && (event.target as HTMLElement).closest("a"))
                  reveal.current = true;
              }}
            >
              <QuestChain
                layers={layers}
                renderName={(node) => {
                  const target = node.current ? null : links.quest(node.id);
                  if (target && node.name !== null)
                    return (
                      <QuestLink id={node.id} categoryKey={target.categoryKey} update={update}>
                        <span className="game-name">{node.name}</span>
                      </QuestLink>
                    );
                  return <span className="game-name">{node.name ?? DASH}</span>;
                }}
              />
            </div>
          )}
        </section>
      )}
      {category && around && (around.previous || around.next) && (
        <nav className="quest-neighbors" aria-label="上一项与下一项">
          <ul>
            {stopLink(around.previous, "previous")}
            {stopLink(around.next, "next")}
          </ul>
        </nav>
      )}
    </article>
  );
}

/* ---------------- point mission detail ---------------- */

export function PointDetails({
  id,
  params,
  update,
  categories,
  hasItem,
}: {
  id: number;
  params: URLSearchParams;
  update: Update;
  categories: Category[];
  hasItem?: (id: number) => boolean;
}) {
  const state = useQuestsQuery("point-missions", async (source) => ({
    missions: await source.all("pointMissions"),
    items: await source.all("items"),
  }));
  const ready = state.status === "ready" ? state.value : undefined;
  const mission = ready?.missions.find((row) => row.id === id);
  const lookup = useMemo<Lookup>(() => {
    const itemNames = new Map((ready?.items ?? []).map((item) => [item.id, item.name]));
    return { questName: () => undefined, itemName: (itemId) => itemNames.get(itemId) };
  }, [ready?.items]);
  const own = mission ? categories.find((row) => row.id === mission.category) : undefined;
  useDetailTitle(mission?.name, `p${id}`);
  const links: Links = useMemo(
    () => ({ update, params, quest: () => null, item: (target) => hasItem?.(target) ?? false }),
    [update, params, hasItem],
  );

  if (state.status === "unconnected") return <Empty title={DASH} />;
  if (state.status === "error")
    return (
      <Empty title="任务资料加载失败" error action={<Retry onClick={state.retry} />}>
        {state.error}
      </Empty>
    );
  if (!ready) return <Loading />;
  if (!mission)
    return (
      <Empty title="这个资料包里没有此点数任务">
        点数任务 #{id} 不在当前资料包里；这不表示它在游戏里不存在或已删除。
      </Empty>
    );
  const view = pointView(mission, lookup);
  const sections: Section[] = [
    ...(view.description
      ? [{ key: "basic", title: "基础说明", rows: [{ label: "说明", pieces: [{ kind: "text" as const, text: view.description }] }] }]
      : []),
    ...(view.goals.length ? [{ key: "goals", title: "完成目标", rows: view.goals }] : []),
    {
      key: "points",
      title: "奖励点数",
      rows: [
        { label: "点数", pieces: [{ kind: "text" as const, text: String(view.rewardPoints) }] },
      ],
    },
  ];
  return (
    <article className="quest-detail" data-point-id={id} aria-labelledby="quest-detail-title">
      <header className="quest-detail-header">
        <small className="quest-detail-number">#{mission.id}</small>
        <h2 id="quest-detail-title" className="game-name" tabIndex={-1}>
          {view.name}
        </h2>
        {own && <CategoryTags owned={[own]} />}
      </header>
      {sections.map((section) => (
        <SectionView key={section.key} section={section} links={links} />
      ))}
    </article>
  );
}
