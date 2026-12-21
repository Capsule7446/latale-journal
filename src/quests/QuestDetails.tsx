import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useSyncExternalStore } from "react";
import type { MouseEvent, ReactNode } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, PackageOpen } from "lucide-react";
import { Dialog, Modal, ModalOverlay } from "react-aria-components";
import { useCardScroll, usePageScroll } from "../card-scroll";
import { ModalClose } from "../modal-shell";
import { GameIcon } from "../icons/GameIcon";
import type { QuestIndexRow } from "../../contracts/quests-v1/types.d.ts";
import { Empty, Loading, Retry } from "../components";
import { markOrigin, originOf } from "../navigation";
import type { Update } from "../navigation";
import { viewPatch } from "../beauty";
import { CategoryName } from "./CategoryName";
import { isDirectory } from "./quest-catalog";
import type { Category } from "./quest-catalog";
import { leavesOf, neighbours, nodeName, parseStopKey, stopKey, stopsOf } from "./directory-model";
import type { Stop } from "./directory-model";
import {
  DASH,
  basicSection,
  chainLayers,
  conditionsSection,
  consumptionSection,
  detailCategory,
  dungeonsSection,
  goalsSection,
  rewardTiers,
  submissionSection,
  successorViews,
} from "./quest-display-model";
import type {
  ActivityPlacement,
  Lookup,
  Piece,
  Row,
  Section,
  TierView,
} from "./quest-display-model";
import { QuestChain } from "./QuestChain";
import { useQuestsQuery } from "./use-quests";

/** URL keys the detail views add to the quests page (all removed when leaving the area). */
export const DETAIL_KEYS = ["quest", "qchain"] as const;
const CLEAR_DETAIL = { quest: null, qchain: null };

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

/* ---------------- shared rendering ---------------- */

export type Links = {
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

export function PieceView({ piece, links }: { piece: Piece; links: Links }) {
  if (piece.kind === "text" && piece.npc) {
    // 每处摆放整段不拆（窄屏只在两处之间换行）；文字与 piece.text 相同。
    const { head, places } = piece.npc;
    return (
      <span className="game-text">
        {head}
        {places.length > 0 && " "}
        {places.map((place, index) => (
          <Fragment key={index}>
            {index > 0 && "、"}
            <span className="quest-npc-place">{place}</span>
          </Fragment>
        ))}
      </span>
    );
  }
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
      <>
        <QuestLink id={piece.id} categoryKey={target.categoryKey} update={links.update}>
          <span className="game-name">{piece.name}</span>
        </QuestLink>
        {piece.showId && <small className="quest-piece-id">#{piece.id}</small>}
      </>
    );
  return <span className="muted">{DASH} #{piece.id}</span>;
}

export function RowList({ rows, links }: { rows: Row[]; links: Links }) {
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
          {/* 桌面：右上角圆形「×」，和名称同一行；手机整页另走 DetailPage。 */}
          <ModalClose className="quest-close" onClick={() => leaveDetail(category, update)} />
          {children}
        </Dialog>
      </Modal>
    </ModalOverlay>
  );
}

const NARROW = "(max-width: 767px)";
const subscribeNarrow = (notify: () => void) => {
  const query = matchMedia(NARROW);
  query.addEventListener("change", notify);
  return () => query.removeEventListener("change", notify);
};
/** Phone width: the detail is a page of its own there (C14), a card over the list on desktop. */
export const useNarrow = () =>
  useSyncExternalStore(
    subscribeNarrow,
    () => matchMedia(NARROW).matches,
    () => false,
  );

/**
 * The phone's detail: a page inside the shell (top bar, footer and bottom bar stay), 「‹ 返回」 as
 * text at its top-left. The list is not shown while the page is up; the scroll position it had is
 * put back when the reader returns to it.
 */
export function DetailPage({
  category,
  update,
  scrollKey,
  children,
}: {
  category: Category | undefined;
  update: Update;
  scrollKey: string;
  children: ReactNode;
}) {
  const fromItem = originOf() === "item";
  // Where the list was scrolled when this page took its place; kept with the history entry so
  // coming back to the page (from an item, say) still knows.
  const listScroll = useRef<number | null>(null);
  if (listScroll.current === null)
    listScroll.current = history.state?.journal?.listScroll ?? window.scrollY;
  useLayoutEffect(() => {
    const saved = listScroll.current ?? 0;
    if (history.state?.journal?.listScroll === undefined)
      history.replaceState(
        { ...history.state, journal: { ...history.state?.journal, listScroll: saved } },
        "",
        location.href,
      );
    return () => {
      // Back on the list of this page: its scroll comes back. Leaving the area (an item opens)
      // is somebody else's scroll.
      const search = new URLSearchParams(location.search);
      if (search.get("area") === "quests" && !search.has("quest"))
        requestAnimationFrame(() => window.scrollTo(0, saved));
    };
  }, []);
  usePageScroll(scrollKey);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) leaveDetail(category, update);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [category, update]);
  return (
    <div className="quest-page" role="region" aria-label="任务详情">
      <div className="quest-page-bar">
        <button
          type="button"
          className="quest-page-back"
          id="quest-back"
          onClick={() => leaveDetail(category, update)}
        >
          <ChevronLeft aria-hidden="true" />
          {fromItem ? "返回道具" : "返回"}
        </button>
      </div>
      {children}
    </div>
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
    // 道具名只读这一项里出现的道具（领取、消耗、目标、奖励的 `item`），不读整个道具集合。
    const itemIds = new Set<number>();
    const collect = (value: unknown, key?: string): void => {
      if (Array.isArray(value)) value.forEach((entry) => collect(entry));
      else if (value && typeof value === "object") {
        const ref = value as { state?: unknown; id?: unknown };
        if (key === "item" && ref.state === "resolved" && typeof ref.id === "number") itemIds.add(ref.id);
        else for (const [name, entry] of Object.entries(value)) collect(entry, name);
      }
    };
    collect(quest);
    const [index, found, chain, catalogs] = await Promise.all([
      source.all("questIndex"),
      Promise.all([...itemIds].map((itemId) => source.find("items", itemId))),
      quest.chainId !== null ? source.find("chains", quest.chainId) : undefined,
      Promise.all(quest.categories.map((category) => source.find("catalogs", category))),
    ]);
    const items = found.filter((row) => row !== undefined);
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
        编号 #{id} 不在当前资料包的任务里。
      </Empty>
    );

  // 上一项／下一项 come from the directory model (#4): the reading order of this category's
  // catalog. `qsel` names the exact position when it points at this quest (a quest shared by
  // several groups sits in each); otherwise the first position of this quest decides.
  const browseCatalog = category && isDirectory(category) ? catalogOf(category.id) : undefined;
  const stops = browseCatalog ? stopsOf(browseCatalog) : [];
  const selected = parseStopKey(params.get("qsel"));
  const wanted = selected?.questId === id ? stopKey(selected.path, id) : null;
  const currentStop =
    stops.find((stop) => stop.key === wanted) ?? stops.find((stop) => stop.questId === id);
  // 活跃: the position decides the level band and the 活跃值 (one quest may sit in several bands
  // with different values), and the walk stays inside the band the reader came from.
  const activity = category?.key === "activity";
  const placement: ActivityPlacement | null =
    activity && browseCatalog && currentStop?.member.activity
      ? {
          levelBand:
            leavesOf(browseCatalog).find((leaf) => leaf.path === currentStop.path)?.node.levelBand ??
            null,
          activityValueRaw: currentStop.member.activity.activityValueRaw,
          randomWeightRaw: currentStop.member.activity.randomWeightRaw,
          kind: browseCatalog.groups[currentStop.groupIndex]
            ? nodeName(browseCatalog.groups[currentStop.groupIndex], currentStop.groupIndex + 1).text
            : null,
          title: currentStop.member.activity.title,
        }
      : null;
  const around = currentStop ? neighbours(stops, currentStop.key, activity) : undefined;
  const sections = [
    basicSection(quest, placement),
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

  const stopLink = (stop: Stop | null | undefined, direction: "previous" | "next") => {
    if (!stop || !category) return null;
    const name = lookup.questName(stop.questId);
    const Icon = direction === "previous" ? ChevronLeft : ChevronRight;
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
      <div className="quest-stage">
      {sections.map((section) => (
        <SectionView key={section.key} section={section} links={links} />
      ))}
      {tiers.length > 0 && (
        <section
          className="quest-block"
          data-section="rewards"
          aria-labelledby="quest-section-rewards"
        >
          <h3 id="quest-section-rewards">分档奖励</h3>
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
                  <small className="muted quest-piece-id">#{next.questId}</small>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {chain && (
        <section className="quest-chain-section" data-section="chain" aria-label="任务链">
          <button
            type="button"
            id="quest-chain-toggle"
            className="button quest-chain-toggle"
            aria-expanded={chainOpen}
            aria-controls="quest-chain-panel"
            onClick={() => setChain(!chainOpen)}
          >
            查看任务链（{chain.nodes.length} 项）
            {chainOpen ? <ChevronUp aria-hidden="true" /> : <ChevronDown aria-hidden="true" />}
          </button>
          {chainOpen && (
            <div
              id="quest-chain-panel"
              className="quest-chain quest-block"
              aria-labelledby="quest-section-chain"
              role="group"
              onClickCapture={(event) => {
                if (plainClick(event) && (event.target as HTMLElement).closest("a"))
                  reveal.current = true;
              }}
            >
              <h3 id="quest-section-chain">任务链</h3>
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
      </div>
    </article>
  );
}

