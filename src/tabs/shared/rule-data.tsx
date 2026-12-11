import { createContext, useContext, useState } from "react";
import type { ComponentType, ReactNode } from "react";
import type {
  ItemRef,
  RuleRows,
} from "../../../contracts/reading-rules-v1/types.d.ts";
import type { Manifest } from "../../../contracts/items-v1/types.d.ts";
import { Empty, Loading, Retry } from "../../components";
import type { DetailPanelProps } from "../../ItemDetails";
import { PreviewLink } from "../../ItemPreview";
import { useRuleQuery, useRuleRow } from "../../use-reading-rules";
import type { RuleResult } from "../../use-reading-rules";
import type { RuleName } from "../../load-reading-rules";
import { limitRows } from "./format";

/* ---------------------------------------------------------------------------------------------
 * Shared plumbing for the detail tabs: the item/manifest context, rule reads, the four read states
 * (未接入 / 读取失败 / 无记录 / 有记录) and the item-reference link. Tabs of every bag use it.
 * ------------------------------------------------------------------------------------------- */

const Env = createContext<DetailPanelProps | null>(null);

export function useTabEnv(): DetailPanelProps {
  const env = useContext(Env);
  if (!env) throw new Error("Detail tab rendered outside of tabPanel()");
  return env;
}

/** Registers a tab component: it receives the panel props and everything below it reads them. */
export function tabPanel(
  Component: ComponentType<DetailPanelProps>,
): ComponentType<DetailPanelProps> {
  return function TabPanel(props) {
    return (
      <Env.Provider value={props}>
        <Component {...props} />
      </Env.Provider>
    );
  };
}

/** Business id of the item being shown. */
export const useItemId = () => Number(useTabEnv().item.id);

/* ---- reads ------------------------------------------------------------------------------- */

/** Several rows of one collection by id; ids with no record are simply missing from the map. */
export function useRuleRowsByIds<K extends RuleName>(
  name: K,
  ids: readonly number[],
  items: Manifest | undefined,
) {
  return useRuleQuery<Map<number, RuleRows[K]>>(
    items,
    `ids\n${name}\n${ids.join(",")}`,
    async (source) => {
      const rows = await Promise.all(ids.map((id) => source.find(name, id)));
      return new Map(
        rows.flatMap((row, index) => (row ? [[ids[index], row] as const] : [])),
      );
    },
  );
}

/** Every row of a collection (all pages). Empty or missing collection is "no record". */
export function useAllRuleRows<K extends RuleName>(
  name: K,
  items: Manifest | undefined,
) {
  return useRuleQuery<RuleRows[K][]>(
    items,
    `all\n${name}`,
    async (source) => {
      const collection = (await source.reader()).manifest.collections.find(
        (entry) => entry.name === name,
      );
      if (!collection || collection.parts.length === 0) return undefined;
      const pages = await Promise.all(
        collection.parts.map((_, ordinal) => source.page(name, ordinal)),
      );
      return pages.flat();
    },
    (rows) => rows.length === 0,
  );
}

/* ---- read states ------------------------------------------------------------------------- */

/**
 * Block-level gate for a tab's main record. The four states stay apart: 未接入 never reads as
 * "none", a failed read offers retry, an absent record does not claim the game has none.
 */
export function Gate<T>({
  result,
  what = "本件在该资料中",
  children,
}: {
  result: RuleResult<T>;
  what?: string;
  children: (value: T) => ReactNode;
}) {
  switch (result.status) {
    case "loading":
      return <Loading />;
    case "unconnected":
      return (
        <p className="muted" data-rule-status="unconnected">
          —
        </p>
      );
    case "error":
      return (
        <Empty
          title="资料读取失败"
          error
          action={<Retry onClick={result.retry} />}
        >
          {result.error}
        </Empty>
      );
    case "absent":
      // 手札是模板：没有这一项的记录写「—」，不写说明句（#68 裁决 2）。
      return (
        <p className="muted" data-rule-status="absent" data-what={what}>
          —
        </p>
      );
    case "ready":
      return <>{children(result.value)}</>;
  }
}

/** Inline state for a lookup inside a table cell or sentence. */
function InlineState({
  result,
  absent,
}: {
  result: RuleResult<unknown>;
  absent: ReactNode;
}) {
  switch (result.status) {
    case "loading":
      return <span className="muted">读取中…</span>;
    case "unconnected":
      return <span className="muted">资料未接入</span>;
    case "error":
      return (
        <span className="muted" role="alert">
          读取失败{" "}
          <button className="link-button" type="button" onClick={result.retry}>
            重试
          </button>
        </span>
      );
    case "absent":
      return <>{absent}</>;
    default:
      return null;
  }
}

/** One related record by id, with inline read states. `missing` is shown when it has no record. */
export function Rule<K extends RuleName>({
  name,
  id,
  missing,
  children,
}: {
  name: K;
  id: number;
  missing?: ReactNode;
  children: (row: RuleRows[K]) => ReactNode;
}) {
  const { manifest } = useTabEnv();
  const result = useRuleRow(name, id, manifest);
  if (result.status === "ready") return <>{children(result.value)}</>;
  return (
    <InlineState
      result={result}
      absent={
        missing ?? <span className="muted">无记录（{name} #{id}）</span>
      }
    />
  );
}

/** Related record whose whole absence is a fact worth a sentence in the tab. */
export function useRelated<K extends RuleName>(name: K, id: number) {
  return useRuleRow(name, id, useTabEnv().manifest);
}

/* ---- item reference ---------------------------------------------------------------------- */

/**
 * resolved → name from the same-snapshot item dictionary, linked; missing → keep the id, no link;
 * excluded → say it is not public, expose nothing; null → empty slot. Never jumps by name.
 */
export function ItemRefView({
  item,
  count,
  fallbackName,
}: {
  item: ItemRef | null;
  count?: number | null;
  /** Name carried by the row itself (e.g. puppet parts), shown when the item is not public. */
  fallbackName?: string | null;
}) {
  const quantity =
    count !== undefined && count !== null ? (
      <small className="quantity"> × {count}</small>
    ) : null;
  if (!item)
    return fallbackName ? (
      <span className="reference">
        {fallbackName}
        <small className="muted"> · 非公开</small>
        {quantity}
      </span>
    ) : (
      <span className="muted">—</span>
    );
  if (item.state === "excluded")
    return (
      <span className="reference">
        {fallbackName ?? <span className="muted">非公开道具</span>}
        {quantity}
      </span>
    );
  if (item.state === "missing")
    return (
      <span className="reference">
        <span>
          道具 #{item.id}
          <small className="muted"> · 目标缺失</small>
        </span>
        {quantity}
      </span>
    );
  return (
    <span className="reference">
      <ResolvedItem id={item.id} />
      {quantity}
    </span>
  );
}

function ResolvedItem({ id }: { id: number }) {
  const { manifest, params, update } = useTabEnv();
  const result = useRuleRow("publicItems", id, manifest);
  const name = result.status === "ready" ? result.value.name : null;
  const query = new URLSearchParams(params);
  query.set("item", String(id));
  query.delete("tab");
  return (
    <PreviewLink
      itemId={id}
      href={`?${query}`}
      data-item-ref={id}
      onClick={(event) => {
        if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)
          return;
        event.preventDefault();
        update({ item: String(id), tab: null, "open-routes": null }, true);
      }}
    >
      {name ?? `道具 #${id}`}
    </PreviewLink>
  );
}

/** Same as ItemRefView for a bare resolved id (e.g. `ownerQuestRaw`-free links from collections). */
export const itemRef = (id: number): ItemRef => ({ id, state: "resolved" });

/* ---- layout helpers ---------------------------------------------------------------------- */

export function Section({
  title,
  note,
  children,
  aside,
}: {
  title: string;
  note?: ReactNode;
  children: ReactNode;
  aside?: ReactNode;
}) {
  return (
    <section className="rule-section">
      <div className="section-heading">
        <h3>{title}</h3>
        {aside}
      </div>
      {note && <p className="muted">{note}</p>}
      {children}
    </section>
  );
}

/** First `limit` rows; the rest behind「等 N 条」(PANELS: 每类最多 3 条／每组先列 5 条). */
export function Limited({
  rows,
  limit,
  label,
  noun = "条",
  inList = true,
}: {
  rows: ReactNode[];
  limit: number;
  label: string;
  noun?: string;
  /** Rendered inside a <ul>: the button then sits in its own <li>. */
  inList?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const { shown, rest } = limitRows(rows, limit, expanded);
  const button = (
    <button
      className="button more-button"
      type="button"
      onClick={() => setExpanded(true)}
    >
      {label}等 {rest} {noun}，展开
    </button>
  );
  return (
    <>
      {shown}
      {rest > 0 && (inList ? <li className="more-row">{button}</li> : button)}
    </>
  );
}

/** Fixed note about where a value stops being data. */
export const Unproven = ({ children }: { children: ReactNode }) => (
  <span className="unproven">〔{children}〕</span>
);
