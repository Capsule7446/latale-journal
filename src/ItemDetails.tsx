import { useEffect, useRef, useState } from "react";
import type { ComponentType } from "react";
import {
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  Link2,
  Maximize2,
  Minimize2,
  PackageOpen,
} from "lucide-react";
import { shareUrl, useDetailExpanded } from "./detail-layout";
import type { Manifest } from "../contracts/items-v1/types.d.ts";
import { categoryLabel } from "./item-data";
import type { Item } from "./item-data";
import type { ItemView, Reference, Relation } from "./display-model";
import { originOf } from "./navigation";
import type { Update } from "./navigation";
import { ItemShow } from "./item-show/ItemShow";
import { PreviewLink } from "./ItemPreview";
import {
  EVIDENCE_COLLECTIONS,
  REQUIRED_COLLECTIONS,
  TAB_EVIDENCE,
  TAB_LABELS,
  TAB_PARAM,
  activeTab,
  resolveTabs,
  tabsForNativeType,
  visibleTabs,
} from "./detail-tabs";
import type { ResolvedTab, RuleName, TabKey } from "./detail-tabs";
import { consumeTabPanels } from "./tabs/consume";
import { equipTabPanels } from "./tabs/equip";
import { GameIcon } from "./icons/GameIcon";
import { otherTabPanels } from "./tabs/other";
import { petTabPanels } from "./tabs/pet";
import { questTabPanels } from "./tabs/quest";
import { sharedTabPanels } from "./tabs/shared";
import { useCollectionsExported, useRuleRow } from "./use-reading-rules";
import type { RuleResult } from "./use-reading-rules";
import { expandedRoutes, groupRoutes, toggleRoute } from "./routes";
import {
  CopyNames,
  Empty,
  Loading,
  Paged,
  Permissions,
  Retry,
  Stats,
  Tabs,
} from "./components";

export type Props = {
  item: ItemView;
  items: ItemView[];
  params: URLSearchParams;
  update: Update;
  onOpen: (id: string) => void;
  back: () => void;
};
const descriptions = (item: ItemView) => (
  <p className="original-text">
    {item.description || <span className="muted">-（说明暂未收录）</span>}
  </p>
);

export function ItemLink({
  reference,
  items,
  onOpen,
  params,
  focusKey,
}: {
  reference: Reference;
  items: ItemView[];
  onOpen: Props["onOpen"];
  params: URLSearchParams;
  focusKey: string;
}) {
  const target = items.find((item) => item.id === reference.id);
  const query = new URLSearchParams(params);
  query.set("item", reference.id);
  query.delete("tab");
  const available = reference.available !== false && target;
  return (
    <span className="reference">
      {available ? (
        <PreviewLink
          itemId={reference.id}
          id={`ref-${focusKey}`}
          href={`?${query}`}
          onClick={(e) => {
            if (!e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) {
              e.preventDefault();
              onOpen(reference.id);
            }
          }}
        >
          {reference.name}
          <ChevronRight aria-hidden="true" />
        </PreviewLink>
      ) : (
        <span>
          {reference.name}
          <small className="muted"> · 目标未收录</small>
        </span>
      )}
      {reference.quantity && <small>× {reference.quantity}</small>}
    </span>
  );
}
export function RelationCard({
  relation,
  props,
  scope,
  index,
}: {
  relation: Relation;
  props: Props;
  scope: string;
  index: number;
}) {
  const schemeKey = `${scope}-${encodeURIComponent(relation.id)}`;
  const link = (role: string) => (reference: Reference, index: number) => (
    <li key={`${reference.id}-${index}`}>
      <ItemLink
        reference={reference}
        focusKey={`${schemeKey}-${role}-${index}`}
        {...props}
      />
    </li>
  );
  return (
    <article
      className="relation-card route-scheme"
      aria-labelledby={`${schemeKey}-title`}
    >
      <span className="eyebrow">方案 {index + 1}</span>
      <h4 id={`${schemeKey}-title`}>{relation.title}</h4>
      {relation.input && (
        <div className="relation-input">
          {relation.route?.kind === "decomposition"
            ? "分解输入"
            : relation.route?.kind === "upgrade"
              ? "升级主道具"
              : "主道具"}
          ：
          <ItemLink
            reference={relation.input}
            focusKey={`${schemeKey}-input`}
            {...props}
          />
        </div>
      )}
      {relation.materials && (
        <section>
          <h5>材料</h5>
          <ul className="reference-list">
            {relation.materials.map(link("material"))}
          </ul>
        </section>
      )}
      {relation.products && (
        <section>
          <h5>产物</h5>
          <ul className="reference-list">
            {relation.products.map(link("product"))}
          </ul>
        </section>
      )}
      {relation.cost !== undefined && (
        <p className="muted">
          费用：{relation.cost === null ? "-" : `${relation.cost} Ely`}
        </p>
      )}
      {relation.condition && (
        <p className="muted">条件：{relation.condition}</p>
      )}
      {relation.location && <p>地点：{relation.location}</p>}
      {relation.note && <p className="original-text">{relation.note}</p>}
    </article>
  );
}
export function Relations({
  props,
  direction,
}: {
  props: Props;
  direction: "sources" | "uses";
}) {
  const { item, params, update } = props;
  const rows = item[direction] || [];
  const incoming = direction === "sources";
  const groups = incoming
    ? [
        "制作",
        "升级",
        ...(rows.some((row) => row.group === "其他来源") ? ["其他来源"] : []),
      ]
    : ["全部", ...new Set(rows.map((row) => row.group))];
  const parameter = `${direction}-group`;
  const requested = params.get(parameter);
  const group =
    requested && groups.includes(requested)
      ? requested
      : incoming
        ? rows[0]?.group || groups[0]
        : groups[0];
  const selected = rows.filter(
    (row) => group === "全部" || row.group === group,
  );
  const prefix = `${item.id}-${direction}-`;
  const routes = groupRoutes(item.id, direction, selected);
  const expanded = expandedRoutes(params);
  return (
    <>
      <Tabs
        tabs={groups.map((group) => [group, group])}
        value={group}
        label={incoming ? "获取方式分组" : "用途分组"}
        onChange={(value) =>
          update({ [parameter]: value, [`${prefix}page`]: "1" })
        }
      />
      {routes.length ? (
        <Paged
          rows={routes.map((route) => {
            const scope = `route-${encodeURIComponent(route.key)}`;
            const open = expanded.includes(route.key);
            return (
              <section className="route-group" key={route.key}>
                <h3 className="route-heading">
                  <button
                    className="route-toggle"
                    type="button"
                    id={`${scope}-toggle`}
                    aria-expanded={open}
                    aria-controls={`${scope}-schemes`}
                    onClick={() =>
                      update({ "open-routes": toggleRoute(params, route.key) })
                    }
                  >
                    <span className="route-description">
                      {route.description}
                    </span>
                    <span className="route-count">
                      {route.schemes.length} 个方案
                    </span>
                    <ChevronDown aria-hidden="true" />
                  </button>
                </h3>
                {route.incomplete && (
                  <p className="route-incomplete muted">
                    途径资料不全，此方案单独显示。
                  </p>
                )}
                <div
                  className="route-schemes"
                  id={`${scope}-schemes`}
                  hidden={!open}
                >
                  {route.schemes.map((relation, index) => (
                    <RelationCard
                      key={relation.id}
                      relation={relation}
                      props={props}
                      scope={scope}
                      index={index}
                    />
                  ))}
                </div>
              </section>
            );
          })}
          params={params}
          update={update}
          prefix={prefix}
        />
      ) : (
        <Empty title={incoming ? "暂未收录此类来源" : "暂未收录此类用途"}>
          {incoming
            ? "没有收录来源，不代表无法获得。"
            : "没有用途记录，不代表无法使用。"}
        </Empty>
      )}
    </>
  );
}
export function Attributes({ props }: { props: Props }) {
  const { item, items, update } = props;
  const versions = (item.versions || [])
    .map((id) => items.find((candidate) => candidate.id === id))
    .filter((candidate): candidate is ItemView => !!candidate);
  return (
    <>
      {versions.length > 0 && (
        <section className="version-section">
          <div className="section-heading">
            <h3>强化版本</h3>
            <span className="muted">{item.form}版 · 各自保留初始形态</span>
          </div>
          <div className="stage-options" role="group" aria-label="强化版本">
            {versions.map((version) => (
              <button
                key={version.id}
                className="button"
                id={`stage-${version.id}`}
                aria-pressed={version.id === item.id}
                onClick={() => update({ item: version.id })}
              >
                {version.stage}
              </button>
            ))}
          </div>
        </section>
      )}
      {(item.jobs || item.levels) && (
        <dl className="requirements" aria-label="使用要求">
          {item.jobs && (
            <div>
              <dt>职业条件</dt>
              <dd>{item.jobs.join("、")}</dd>
            </div>
          )}
          {item.levels?.normal !== undefined && (
            <div>
              <dt>普通等级</dt>
              <dd>{item.levels.normal}</dd>
            </div>
          )}
          {item.levels?.transcend1 !== undefined && (
            <div>
              <dt>超越Ⅰ</dt>
              <dd>{item.levels.transcend1}</dd>
            </div>
          )}
          {item.levels?.transcend2 !== undefined && (
            <div>
              <dt>超越Ⅱ</dt>
              <dd>{item.levels.transcend2}</dd>
            </div>
          )}
        </dl>
      )}
      <section>
        <h3>基础属性</h3>
        <Stats rows={item.stats || []} />
      </section>
      {!!item.effects?.length && (
        <section>
          <h3>装备特效</h3>
          {item.effects.map((effect, i) => (
            <p className="original-text" key={i}>
              {effect}
            </p>
          ))}
        </section>
      )}
      {!!item.affixes?.length && (
        <section>
          <h3>普通词条候选</h3>
          {item.affixes.some((affix) => affix.min !== undefined) ? (
            <>
              <p className="muted">初始候选池 · 80% 是区间参考位置，非概率。</p>
              <table className="affix-table">
                <thead>
                  <tr>
                    <th>词条</th>
                    <th>最小</th>
                    <th>最大</th>
                    <th>80%</th>
                  </tr>
                </thead>
                <tbody>
                  {item.affixes.map((affix, i) => (
                    <tr key={i}>
                      <th scope="row">
                        {affix.name}
                        <small>{affix.unit || "单位暂缺"}</small>
                      </th>
                      <td>{affix.min ?? "-"}</td>
                      <td>{affix.max ?? "-"}</td>
                      <td
                        title={
                          !affix.unit ? "缺少单位，无法给出参考值" : undefined
                        }
                      >
                        {affix.reference ?? "-"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          ) : (
            <ul className="affix-list">
              {item.affixes.map((affix, i) => (
                <li key={i}>{affix.name}</li>
              ))}
            </ul>
          )}
        </section>
      )}
      {!!item.awakening?.length && (
        <section>
          <h3>武器觉醒词条</h3>
          <p className="muted">候选阶段与强化版本独立；各阶段完整展开。</p>
          {item.awakening.map((stage) => (
            <section className="awakening-stage" key={stage.stage}>
              <h4>{stage.stage}</h4>
              <ul>
                {stage.candidates.map((candidate, i) => (
                  <li key={i}>{candidate}</li>
                ))}
              </ul>
            </section>
          ))}
        </section>
      )}
      <section className="item-notes">
        <h3>道具说明</h3>
        {descriptions(item)}
      </section>
      <Permissions item={item} />
    </>
  );
}
export function Effects({ item }: { item: ItemView }) {
  return (
    <>
      {item.title && (
        <section>
          <h3>对应称号 · {item.title.name}</h3>
          <p className="title-chance">
            本书解锁成功率 <strong>{item.title.chance ?? "-"}</strong>
          </p>
          <Stats rows={item.title.stats} />
          <p className="original-text">{item.title.effect}</p>
          <p className="muted">称号独立页面尚未接入。</p>
        </section>
      )}
      {!!item.buffs?.length && (
        <section>
          <div className="section-heading">
            <h3>关联 Buff</h3>
            <CopyNames
              names={item.buffs.flatMap((buff) =>
                buff.name ? [buff.name] : [],
              )}
            />
          </div>
          {item.buffs.map((buff, index) => (
            <article className="buff-row" key={index}>
              <div>
                <small className="muted">{buff.target}</small>
                <h4>{buff.name ?? "-（名称暂缺）"}</h4>
                <p className="original-text">
                  {buff.description ?? "-（说明暂缺）"}
                </p>
              </div>
              {buff.name && <CopyNames names={[buff.name]} label="复制名称" />}
            </article>
          ))}
        </section>
      )}
      <section>
        <h3>道具使用说明</h3>
        {descriptions(item)}
      </section>
      <Permissions item={item} />
    </>
  );
}


/* ------------------------------------------------------------------------------------------
 * Detail frame for items-v2 `Item` records (live path). Header, tab bar and one mount point.
 * Tab content is added by registering a component in `tabPanels`; nothing else here changes.
 * The components above are the earlier ItemView-based blocks, kept for those tickets to reuse.
 * ---------------------------------------------------------------------------------------- */

export type ItemDetailsProps = {
  item: Item;
  /** Items release the record came from; rule lookups are paired with it. */
  manifest: Manifest | undefined;
  params: URLSearchParams;
  update: Update;
  back: () => void;
};
export type DetailPanelProps = ItemDetailsProps & { tab: TabKey };

/** Mount point: later tickets register their tab content here (#21 展示, #22, #23, #25). */
export const tabPanels: Partial<Record<TabKey, ComponentType<DetailPanelProps>>> =
  {
    display: ({ item, manifest }) => <ItemShow item={item} manifest={manifest} />,
    ...sharedTabPanels,
    ...equipTabPanels,
    ...consumeTabPanels,
    ...otherTabPanels,
    ...questTabPanels,
    ...petTabPanels,
  };

/**
 * Tab list for one item. Rule rows are read through the shared J#28 hooks, one per collection
 * some tab of this type depends on; the others are not requested. The hook list is constant
 * (every evidence collection) so hook order never changes between items.
 */
export function useDetailTabs(
  item: Item,
  manifest: Manifest | undefined,
  requested: string | null,
) {
  const { nativeType, bag } = item.placement;
  const { known, tabs } = tabsForNativeType(nativeType);
  const needed = new Set<RuleName>(
    tabs.flatMap((key) => (key === "display" ? [] : (TAB_EVIDENCE[key]?.name ?? []))),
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
    (key) => key !== "display" && TAB_EVIDENCE[key]?.requires,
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
    <div className="detail-tabs" role="tablist" aria-label="道具详情标签" ref={strip}>
      {tabs.map((tab) => {
        const disabled = tab.status === "unconnected";
        const index = enabled.indexOf(tab);
        return (
          <button
            key={tab.key}
            id={`detail-tab-${tab.key}`}
            role="tab"
            type="button"
            aria-selected={tab.key === active}
            aria-controls="detail-panel"
            disabled={disabled}
            title={disabled ? "资料未接入" : undefined}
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
            {disabled ? `${tab.label}（未接入）` : tab.label}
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
    return <Empty title="资料未接入">此标签的资料来源尚未接入。</Empty>;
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
    <Empty title="标签内容待接入">此标签的内容由后续任务接入。</Empty>
  );
}

/** 复制分享链接：只含道具、标签、目标阶和所选方案。 */
function CopyLink({ params }: { params: URLSearchParams }) {
  const [copied, setCopied] = useState<"done" | "failed" | null>(null);
  const url = shareUrl(params, location.href);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(null), 2500);
    return () => clearTimeout(timer);
  }, [copied]);
  return (
    <button
      type="button"
      className="button"
      data-share-url={url}
      onClick={() =>
        navigator.clipboard
          ?.writeText(url)
          .then(() => setCopied("done"), () => setCopied("failed")) ?? setCopied("failed")
      }
    >
      <Link2 aria-hidden="true" />
      <span role="status">
        {copied === "done" ? "已复制链接" : copied === "failed" ? "复制失败，请从地址栏复制" : "复制链接"}
      </span>
    </button>
  );
}

export function ItemDetails(props: ItemDetailsProps) {
  const { item, manifest, params, update, back } = props;
  const detail = useDetailTabs(item, manifest, params.get(TAB_PARAM));
  const { active } = detail;
  const [expanded, setExpanded] = useDetailExpanded();
  return (
    <div className="detail-inner">
      <div className="detail-toolbar">
        <button className="button back-button" onClick={back}>
          <ArrowLeft />
          {originOf() === "quest"
            ? "返回任务"
            : history.state?.journal?.fromItem
              ? "返回上一页"
              : "返回列表"}
        </button>
        <span className="detail-toolbar-actions">
          <CopyLink params={params} />
          {/* 窄屏本来就是全宽：样式把它隐藏（容器宽度 < 1024px）。 */}
          <button
            type="button"
            className="button expand-button"
            data-expanded={expanded}
            onClick={() => setExpanded(!expanded)}
          >
            {expanded ? <Minimize2 aria-hidden="true" /> : <Maximize2 aria-hidden="true" />}
            {expanded ? "收起" : "展开"}
          </button>
        </span>
      </div>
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
            {categoryLabel(item)}
          </p>
        </div>
      </header>
      <DetailTabBar
        tabs={detail.shown}
        active={active}
        onChange={(key) =>
          update({ [TAB_PARAM]: key === "display" ? null : key, sub: null })
        }
      />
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
    </div>
  );
}
