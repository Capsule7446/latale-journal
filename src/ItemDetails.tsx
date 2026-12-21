import { useEffect, useRef } from "react";
import type { ComponentType } from "react";
import { PackageOpen } from "lucide-react";
import { ModalClose, ModalHead, ModalStage } from "./modal-shell";
import { SEGMENTED_TAB, SEGMENTED_TABLIST } from "./SegmentedTabs";
import type { Manifest } from "../contracts/items-v1/types.d.ts";
import { categoryPath } from "./item-data";
import type { Item } from "./item-data";
import { DetailBar } from "./ItemDetailCard";
import { ItemShow } from "./item-show/ItemShow";
import { TradeStatus } from "./item-show/TradeStatus";
import {
  EVIDENCE_COLLECTIONS,
  REQUIRED_COLLECTIONS,
  TAB_EVIDENCE,
  TAB_PARAM,
  activeTab,
  resolveTabs,
  tabsForNativeType,
  visibleTabs,
} from "./detail-tabs";
import type {
  DetailPanelProps,
  ItemDetailsProps,
  ResolvedTab,
  RuleName,
  TabKey,
} from "./detail-tabs";
import { consumeTabPanels } from "./tabs/consume";
import { equipTabPanels } from "./tabs/equip";
import { GameIcon } from "./icons/GameIcon";
import { otherTabPanels } from "./tabs/other";
import { petTabPanels } from "./tabs/pet";
import { questTabPanels } from "./tabs/quest";
import { sharedTabPanels } from "./tabs/shared";
import { useCollectionsExported, useRuleRow } from "./use-reading-rules";
import type { RuleResult } from "./use-reading-rules";
import { Empty, Loading, Retry } from "./components";

/*
 * Detail frame for items-v2 `Item` records: header, trade status, tab bar and one mount point.
 * Tab content is registered in `tabPanels`; which tabs exist is decided by detail-tabs.ts.
 */

// The props live in detail-tabs.ts so tab panels need not import this file; re-exported here.
export type { DetailPanelProps, ItemDetailsProps };

/**
 * Tab content by key. A later spread overrides an earlier one for the same key; `consumeTabPanels`
 * must come after `sharedTabPanels` and `equipTabPanels`, because it replaces their `sources` and
 * `effects` (the consumable panels branch on the item and fall back to the shared ones).
 */
export const tabPanels: Partial<Record<TabKey, ComponentType<DetailPanelProps>>> =
  {
    display: ({ item, manifest, update }) => (
      <ItemShow item={item} manifest={manifest} onOpenForm={(id) => update({ item: id })} />
    ),
    ...sharedTabPanels,
    ...equipTabPanels,
    ...consumeTabPanels,
    ...otherTabPanels,
    ...questTabPanels,
    ...petTabPanels,
  };

/**
 * Tab list for one item. `useRuleRow` is called once for every evidence collection so hook order
 * never changes between items; collections no tab of this type needs get `undefined` as manifest
 * and send no request.
 */
export function useDetailTabs(
  item: Item,
  manifest: Manifest | undefined,
  requested: string | null,
) {
  const { nativeType, bag } = item.placement;
  const { known, tabs } = tabsForNativeType(nativeType);
  const needed = new Set<RuleName>(
    tabs.flatMap((key) => (key === "display" ? [] : [TAB_EVIDENCE[key].name])),
  );
  const id = Number(item.id);
  const results = new Map<RuleName, RuleResult<unknown>>();
  for (const name of EVIDENCE_COLLECTIONS)
    results.set(
      name,
      useRuleRow(name, id, needed.has(name) ? manifest : undefined) as RuleResult<unknown>,
    );
  // Collections a tab of this type needs exported at all; read only when such a tab exists.
  const needsExport = tabs.some(
    (key) => key !== "display" && TAB_EVIDENCE[key].requires,
  );
  const exported = useCollectionsExported(
    REQUIRED_COLLECTIONS,
    needsExport ? manifest : undefined,
  );
  const resolved = resolveTabs(
    nativeType,
    (name) => results.get(name) ?? { status: "unconnected" },
    { bag },
    (name) => (exported.status === "ready" ? exported.value.get(name) : undefined),
  );
  return {
    known,
    resolved,
    shown: visibleTabs(resolved, requested),
    active: activeTab(resolved, requested),
    retry: () => {
      for (const [name, result] of results)
        if (needed.has(name) && result.status === "error") result.retry();
      if (exported.status === "error") exported.retry();
    },
  };
}

function DetailTabBar({
  tabs,
  active,
  onChange,
}: {
  tabs: ResolvedTab[];
  active: TabKey;
  onChange: (key: TabKey) => void;
}) {
  const enabled = tabs.filter((tab) => tab.status !== "unconnected");
  const strip = useRef<HTMLDivElement>(null);
  // 当前标签始终在可见范围内：只横向滚动标签条，不带动页面纵向滚动。
  useEffect(() => {
    const bar = strip.current;
    const current = bar?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!bar || !current) return;
    const area = bar.getBoundingClientRect();
    const box = current.getBoundingClientRect();
    if (box.left < area.left) bar.scrollLeft += box.left - area.left - 12;
    else if (box.right > area.right) bar.scrollLeft += box.right - area.right + 12;
  }, [active, tabs.length]);
  return (
    <div className={SEGMENTED_TABLIST} role="tablist" aria-label="道具详情标签" ref={strip}>
      {tabs.map((tab) => {
        const disabled = tab.status === "unconnected";
        const index = enabled.indexOf(tab);
        return (
          <button
            key={tab.key}
            id={`detail-tab-${tab.key}`}
            className={SEGMENTED_TAB}
            role="tab"
            type="button"
            aria-selected={tab.key === active}
            aria-controls="detail-panel"
            disabled={disabled}
            tabIndex={tab.key === active ? 0 : -1}
            onClick={() => onChange(tab.key)}
            onKeyDown={(event) => {
              let next = index;
              if (event.key === "ArrowRight") next = (index + 1) % enabled.length;
              else if (event.key === "ArrowLeft")
                next = (index - 1 + enabled.length) % enabled.length;
              else if (event.key === "Home") next = 0;
              else if (event.key === "End") next = enabled.length - 1;
              else return;
              event.preventDefault();
              onChange(enabled[next].key);
              document.getElementById(`detail-tab-${enabled[next].key}`)?.focus();
            }}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}

function Panel(props: DetailPanelProps & { detail: ReturnType<typeof useDetailTabs> }) {
  const { tab, detail } = props;
  const current = detail.resolved.find((entry) => entry.key === tab)!;
  if (current.status === "unconnected")
    // 资料还没接入的标签：模板写「—」，不写说明句（#68 裁决 2）。
    return (
      <p className="muted" data-rule-status="unconnected">
        —
      </p>
    );
  if (current.status === "loading") return <Loading />;
  if (current.status === "error")
    return (
      <Empty title="资料读取失败" error action={<Retry onClick={detail.retry} />}>
        {current.error}
      </Empty>
    );
  const Content = tabPanels[tab];
  return Content ? (
    <Content {...props} />
  ) : (
    <p className="muted" data-rule-status="unconnected">
      —
    </p>
  );
}

export function ItemDetails(props: ItemDetailsProps) {
  const { item, manifest, params, update, back } = props;
  const detail = useDetailTabs(item, manifest, params.get(TAB_PARAM));
  const { active } = detail;
  return (
    <div className="detail-inner">
      <ModalHead>
        <DetailBar onClose={back} />
        <header className="detail-heading">
          <GameIcon
            target={{ kind: "item", id: Number(item.id) }}
            placeholder={<PackageOpen />}
            unconnectedText="图标资料未接入"
          />
          <div>
            <span className="eyebrow">道具 #{item.id}</span>
            <h2 id="detail-title" tabIndex={-1}>
              {item.name}
            </h2>
            <p
              className="category-path"
              data-category-status={item.category.status}
            >
              {categoryPath(item)}
            </p>
          </div>
          <ModalClose onClick={back} />
        </header>
        {/* 交易状态行：头部下方、标签栏上方，写交易、存仓、拍卖三项（TradeStatus）。 */}
        <div className="detail-status" data-slot="trade-status">
          <TradeStatus item={item} />
        </div>
        <DetailTabBar
          tabs={detail.shown}
          active={active}
          onChange={(key) =>
            update({ [TAB_PARAM]: key === "display" ? null : key, sub: null })
          }
        />
      </ModalHead>
      <ModalStage>
        <div
          className="detail-body"
          id="detail-panel"
          role="tabpanel"
          aria-labelledby={`detail-tab-${active}`}
          data-tab={active}
          data-type-known={detail.known}
        >
          <Panel {...props} tab={active} detail={detail} />
        </div>
      </ModalStage>
    </div>
  );
}
