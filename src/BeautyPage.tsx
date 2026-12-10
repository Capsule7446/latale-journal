import { useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { ToggleButton, ToggleButtonGroup } from "react-aria-components";
import { ImageOff, Search, X } from "lucide-react";
import { Empty, Loading, Pager, Retry } from "./components";
import { pageState } from "./catalog";
import { FashionCard, FashionGrid } from "./fashion/FashionCard";
import { FashionDialog, ItemRefText, orDash } from "./fashion/FashionDialog";
import type { DialogTab } from "./fashion/FashionDialog";
import { FashionNav } from "./fashion/FashionNav";
import { useRenewalByItem } from "./fashion/use-renewal";
import { GameIcon } from "./icons/GameIcon";
import type { Item } from "./item-data";
import type { Manifest } from "../contracts/items-v1/types.d.ts";
import type { Patch, Update } from "./navigation";
import {
  BEAUTY_PARTS,
  SHINING,
  canSort,
  cardLabel,
  dyeRows,
  beautyQuery,
  filterStyles,
  genderText,
  hasDyeTab,
  hasGender,
  levelOptions,
  levelText,
  listedStyles,
  refView,
  styleChance,
  ticketRows,
} from "./beauty";
import type { BeautyStyle, PartKey, SortMode } from "./beauty";
import { useBeautyStyles } from "./use-beauty";

const count = (value: number) => value.toLocaleString("zh-CN");
const partKeyOf = (position: number): PartKey =>
  BEAUTY_PARTS.find((part) => part.position === position)?.key ?? "hair";
const iconTarget = (style: BeautyStyle) => ({
  kind: "frame" as const,
  resourceId: style.icon.resourceId,
  index: style.icon.index,
});
const SORTS: { key: SortMode | "default"; label: string }[] = [
  { key: "default", label: "默认" },
  { key: "asc", label: "概率升序" },
  { key: "desc", label: "概率降序" },
];

function StyleIcon({ style, decorative = true }: { style: BeautyStyle; decorative?: boolean }) {
  return (
    <GameIcon
      target={iconTarget(style)}
      placeholder={<ImageOff />}
      unconnectedText="—"
      className="beauty-icon"
      decorative={decorative}
    />
  );
}

/** 展示：游戏悬停框的版式——名称、永久激活时尚值；闪耀发型再加一行重复保存时尚值。 */
function ShowTab({ style }: { style: BeautyStyle }) {
  return (
    <dl className="fashion-show">
      <div className="fashion-show-name">
        <dt className="visually-hidden">名称</dt>
        <dd>{style.name ?? "—"}</dd>
      </div>
      <div>
        <dt>永久激活时尚值</dt>
        <dd>{orDash(style.fashionScore)}</dd>
      </div>
      {style.position === 3 && style.category === SHINING && (
        <div>
          <dt>重复保存时尚值</dt>
          <dd>—</dd>
        </div>
      )}
    </dl>
  );
}

/** 获取方式：每张券一行（方式｜道具｜数量｜概率｜焕新值）；不适用的格子留空，查不到的写「—」。 */
function ObtainTab({
  style,
  nameOf,
  renewal,
}: {
  style: BeautyStyle;
  nameOf: (id: number) => string | null;
  renewal: Map<number, number> | undefined;
}) {
  return (
    <table className="fashion-table">
      <thead>
        <tr>
          <th scope="col" className="fashion-col-method">方式</th>
          <th scope="col">道具</th>
          <th scope="col" className="fashion-col-count">数量</th>
          <th scope="col" className="fashion-col-chance">概率</th>
          <th scope="col" className="fashion-col-renewal">焕新值</th>
        </tr>
      </thead>
      <tbody>
        {ticketRows(style).map((row) => (
          <tr key={row.key}>
            <td className="fashion-col-method">{row.method}</td>
            <td>
              <small className="fashion-method-inline">{row.method}</small>
              <ItemRefText view={refView(row.item, nameOf)} />
              {row.count !== null && <span className="fashion-count-inline"> ×{row.count}</span>}
            </td>
            <td className="fashion-col-count">{row.count === null ? "" : `×${row.count}`}</td>
            <td className="fashion-col-chance">{row.chance?.text ?? ""}</td>
            <td className="fashion-col-renewal">
              {row.item?.id != null ? orDash(renewal?.get(row.item.id)) : "—"}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** 染色：颜色｜换色概率（创意染色券），按概率升序；款式没有颜色权重时不画概率列。 */
function DyeTab({ style }: { style: BeautyStyle }) {
  const rows = dyeRows(style);
  const weighted = rows.every((row) => row.chance);
  return (
    <>
      <h3 className="fashion-section">染色 {style.colors.length} 色</h3>
      <table className="fashion-table fashion-dye">
        <thead>
          <tr>
            <th scope="col">颜色</th>
            {weighted && <th scope="col" className="fashion-col-chance">换色概率</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key}>
              <td>
                <span className="fashion-swatch" aria-hidden="true" />
                {row.label}
              </td>
              {weighted && <td className="fashion-col-chance">{row.chance!.text}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

function StyleDialog({
  style,
  items,
  tab,
  onTab,
  onClose,
}: {
  style: BeautyStyle;
  items: { manifest: Manifest | undefined; nameOf: (id: number) => string | null };
  tab: string;
  onTab: (id: string) => void;
  onClose: () => void;
}) {
  const renewal = useRenewalByItem(items.manifest);
  const chance = styleChance(style);
  const tabs: DialogTab[] = [
    { id: "show", label: "展示", content: <ShowTab style={style} /> },
    ...(ticketRows(style).length
      ? [
          {
            id: "obtain",
            label: "获取方式",
            content: <ObtainTab style={style} nameOf={items.nameOf} renewal={renewal} />,
          },
        ]
      : []),
    ...(hasDyeTab(style) ? [{ id: "dye", label: "染色", content: <DyeTab style={style} /> }] : []),
  ];
  return (
    <FashionDialog
      onClose={onClose}
      icon={<StyleIcon style={style} decorative={false} />}
      kicker={`${BEAUTY_PARTS.find((part) => part.position === style.position)?.label ?? "—"} #${style.id}`}
      title={style.name ?? "—"}
      tags={[
        genderText(style),
        chance.state === "weighted"
          ? `${levelText(style)} · ${chance.text}`
          : levelText(style),
      ]}
      tabs={tabs}
      tab={tab}
      onTab={onTab}
    />
  );
}

export function BeautyPage({
  items,
  manifest,
  params,
  update,
  statusText,
  itemsUnavailable,
}: {
  items: Item[];
  /** Items release the rules package is paired with; undefined until the items are read. */
  manifest: Manifest | undefined;
  params: URLSearchParams;
  update: Update;
  statusText: string;
  /** What to show while the items release is loading, failed or not connected. */
  itemsUnavailable: ReactNode;
}) {
  const rules = useBeautyStyles(manifest);
  const styles = rules.status === "ready" ? rules.value : undefined;
  const listed = useMemo(() => (styles ? listedStyles(styles) : undefined), [styles]);
  const byStyle = useMemo(
    () => new Map((listed ?? []).map((style) => [style.id, style])),
    [listed],
  );
  const byItem = useMemo(() => new Map(items.map((item) => [item.id, item.name])), [items]);
  const nameOf = (id: number) => byItem.get(String(id)) ?? null;
  const requested = params.get("style");
  const selected = requested && /^[1-9]\d*$/.test(requested) ? byStyle.get(Number(requested)) : undefined;
  const query = beautyQuery(params);
  // A shared link to one style opens on that style's own sub-category.
  const part = selected ? partKeyOf(selected.position) : query.part;
  const active = { ...query, part };
  const filtered = useMemo(
    () => (listed ? filterStyles(listed, active) : []),
    [listed, active.part, active.q, active.levels.join(","), active.gender, active.sort],
  );
  const levels = useMemo(() => (listed ? levelOptions(listed, part) : []), [listed, part]);
  const page = pageState(params, filtered.length, "b");

  // Search box: same debounce and IME handling as the item search.
  const [draft, setDraft] = useState(query.q);
  const [composing, setComposing] = useState(false);
  const latestUpdate = useRef(update);
  latestUpdate.current = update;
  useEffect(() => setDraft(query.q), [query.q]);
  useEffect(() => {
    if (composing || draft === query.q) return;
    const timer = setTimeout(() => latestUpdate.current({ q: draft, bpage: "1" }), 220);
    return () => clearTimeout(timer);
  }, [draft, composing, query.q]);
  useEffect(() => {
    const previous = document.title;
    document.title = "美容 · 彩虹岛手札";
    return () => {
      document.title = previous;
    };
  }, []);

  const filter = (patch: Patch) => update({ ...patch, bpage: "1" });
  const choosePart = (key: PartKey) =>
    update({
      part: key === "hair" ? null : key,
      lv: null,
      sort: null,
      style: null,
      dtab: null,
      bpage: "1",
    });
  const chooseLevels = (keys: string[]) =>
    filter({ lv: keys.join(",") || null, sort: canSort(keys) ? query.sort || null : null });
  const select = (id: number) => update({ style: String(id), dtab: null }, true);
  const leave = () => {
    if (history.state?.journal?.depth) history.back();
    else update({ style: null, dtab: null });
  };

  const status = !manifest
    ? statusText
    : rules.status === "ready"
      ? `已接入 ${count(listed!.length)} 款 · ${manifest.gameVersion}`
      : rules.status === "loading"
        ? "正在读取资料…"
        : rules.status === "error"
          ? "资料加载失败"
          : rules.status === "absent"
            ? "—"
            : "资料未接入";
  const unavailable = !manifest ? (
    itemsUnavailable
  ) : rules.status === "loading" ? (
    <Loading />
  ) : rules.status === "error" ? (
    <Empty title="资料加载失败" error action={<Retry onClick={rules.retry} />}>
      {rules.error}
    </Empty>
  ) : (
    <Empty title="—" />
  );
  const sortable = canSort(active.levels);
  const dialogTab = params.get("dtab") ?? "show";
  return (
    <main
      id="main-content"
      data-data-version={manifest?.dataVersion}
      className="site-content fashion-page"
    >
      <div className="data-notice">
        <div className="data-feedback">
          <p id="data-status" role="status">
            {status}
          </p>
          {rules.status === "error" && <p role="alert">{rules.error}</p>}
        </div>
      </div>
      <section className="search-area fashion-top" aria-label="美容搜索与筛选">
        <div className="page-heading">
          <h1>美容</h1>
        </div>
        <FashionNav current="beauty" />
        <fieldset className="fashion-filters" disabled={!listed} aria-describedby="data-status">
          <form
            className="search-box"
            role="search"
            onSubmit={(event) => {
              event.preventDefault();
              if (!composing) filter({ q: draft });
            }}
          >
            <Search aria-hidden="true" />
            <input
              id="beauty-search"
              aria-label="搜索款式名或颜色名"
              placeholder="搜索款式名 / 颜色名"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onCompositionStart={() => setComposing(true)}
              onCompositionEnd={(event) => {
                setComposing(false);
                setDraft(event.currentTarget.value);
              }}
            />
            {draft && (
              <button
                className="icon-button"
                type="button"
                aria-label="清空搜索"
                onClick={() => {
                  setDraft("");
                  filter({ q: null });
                  document.getElementById("beauty-search")?.focus();
                }}
              >
                <X />
              </button>
            )}
          </form>
          <div className="fashion-controls">
            <ToggleButtonGroup
              className="fashion-chips"
              aria-label="子类"
              selectionMode="single"
              disallowEmptySelection
              selectedKeys={[part]}
              onSelectionChange={(keys) => {
                const next = [...keys][0];
                if (typeof next === "string" && next !== part) choosePart(next as PartKey);
              }}
            >
              {BEAUTY_PARTS.map((entry) => (
                <ToggleButton key={entry.key} id={entry.key} className="fashion-chip">
                  {entry.label}
                </ToggleButton>
              ))}
            </ToggleButtonGroup>
            <div className="fashion-field">
              <span className="fashion-field-label" aria-hidden="true">
                品质
              </span>
              <ToggleButtonGroup
                className="fashion-chips"
                aria-label="品质"
                selectionMode="multiple"
                selectedKeys={active.levels}
                onSelectionChange={(keys) => chooseLevels([...keys].map(String))}
              >
                {levels.map((level) => (
                  <ToggleButton key={level.key} id={level.key} className="fashion-chip">
                    {level.label}
                  </ToggleButton>
                ))}
              </ToggleButtonGroup>
            </div>
            {hasGender(part) && (
              <div className="fashion-field">
                <span className="fashion-field-label" aria-hidden="true">
                  性别
                </span>
                <ToggleButtonGroup
                  className="fashion-chips"
                  aria-label="性别"
                  selectionMode="single"
                  disallowEmptySelection
                  selectedKeys={[active.gender || "all"]}
                  onSelectionChange={(keys) => {
                    const next = [...keys][0];
                    if (typeof next === "string") filter({ gender: next === "all" ? null : next });
                  }}
                >
                  <ToggleButton id="all" className="fashion-chip">
                    全部
                  </ToggleButton>
                  <ToggleButton id="1" className="fashion-chip">
                    男
                  </ToggleButton>
                  <ToggleButton id="2" className="fashion-chip">
                    女
                  </ToggleButton>
                </ToggleButtonGroup>
              </div>
            )}
          </div>
        </fieldset>
      </section>
      <section className="results-panel fashion-results" id="beauty-results" aria-label="款式">
        <div className="results-heading">
          <h2>
            共 <span>{listed ? count(filtered.length) : "—"}</span> 款
          </h2>
          {listed && sortable && (
            <div className="fashion-field fashion-sort">
              <span className="fashion-field-label" aria-hidden="true">
                排序
              </span>
              <ToggleButtonGroup
                className="fashion-chips"
                aria-label="排序"
                selectionMode="single"
                disallowEmptySelection
                selectedKeys={[active.sort || "default"]}
                onSelectionChange={(keys) => {
                  const next = [...keys][0];
                  if (typeof next === "string")
                    update({ sort: next === "default" ? null : next, bpage: "1" });
                }}
              >
                {SORTS.map((entry) => (
                  <ToggleButton key={entry.key} id={entry.key} className="fashion-chip">
                    {entry.label}
                  </ToggleButton>
                ))}
              </ToggleButtonGroup>
            </div>
          )}
        </div>
        {!listed ? (
          unavailable
        ) : (
          <>
            <FashionGrid>
              {filtered.slice(page.start, page.start + page.size).map((style) => (
                <FashionCard
                  key={style.id}
                  id={`beauty-link-${style.id}`}
                  data={{ "style-id": style.id }}
                  icon={<StyleIcon style={style} />}
                  name={style.name ?? "—"}
                  caption={cardLabel(style)}
                  selected={selected?.id === style.id}
                  onPress={() => select(style.id)}
                />
              ))}
            </FashionGrid>
            {!filtered.length && <Empty title="没有匹配的款式" />}
            <Pager
              total={filtered.length}
              params={params}
              update={update}
              prefix="b"
              label="款式"
            />
          </>
        )}
      </section>
      {requested && listed && (
        <>
          {selected ? (
            <StyleDialog
              key={selected.id}
              style={selected}
              items={{ manifest, nameOf }}
              tab={dialogTab}
              onTab={(id) => update({ dtab: id === "show" ? null : id })}
              onClose={leave}
            />
          ) : (
            <FashionDialog
              onClose={leave}
              icon={null}
              kicker={`#${requested}`}
              title="—"
              tags={[]}
              tabs={[{ id: "show", label: "展示", content: <Empty title="此资料版本未收录该款式" /> }]}
              tab="show"
              onTab={() => {}}
            />
          )}
        </>
      )}
    </main>
  );
}
