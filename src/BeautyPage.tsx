import { useEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent, MouseEvent, ReactNode } from "react";
import { ArrowLeft, ChevronRight, ImageOff, Search, X } from "lucide-react";
import { CheckLabel, Empty, Loading, Pager, Retry } from "./components";
import { pageState } from "./catalog";
import { GameIcon } from "./icons/GameIcon";
import { placeholderText } from "./icons/icon-text";
import { useIcon } from "./icons/use-icons";
import type { Item } from "./item-data";
import type { Manifest } from "../contracts/items-v1/types.d.ts";
import type { Patch, Update } from "./navigation";
import {
  BEAUTY_PARTS,
  activations,
  beautyQuery,
  colorCountText,
  colorRows,
  filterStyles,
  genderText,
  hasLevelAndColor,
  levelOptions,
  levelText,
  partLabel,
  refView,
  styleChance,
  viewPatch,
} from "./beauty";
import type { BeautyStyle, Chance, PartKey, RefView } from "./beauty";
import { useBeautyStyles } from "./use-beauty";

const DRAW_NOTE = "概率＝配置权重 ÷ 同组权重和；没有游戏公告核对（推算、非公告）。";
const SIZES = [20, 50, 100];
const partKeyOf = (position: number): PartKey =>
  BEAUTY_PARTS.find((part) => part.position === position)?.key ?? "hair";
const count = (value: number) => value.toLocaleString("zh-CN");

/** 公开道具：名称取自同版道具资料，能查到才链到道具详情；不公开的只写「无公开道具」。 */
function RefText({
  view,
  openItem,
}: {
  view: RefView;
  openItem: (id: number) => void;
}) {
  switch (view.kind) {
    case "hidden":
      return <span className="muted">无公开道具</span>;
    case "unset":
      return <span className="muted">资料未配置道具</span>;
    case "missing":
      return (
        <span>
          道具 #{view.id} <small className="muted">（道具资料未收录该编号）</small>
        </span>
      );
    case "item":
      return view.name === null ? (
        <span>
          道具 #{view.id} <small className="muted">（道具资料未接入该编号）</small>
        </span>
      ) : (
        <>
          <a
            className="beauty-item-link"
            href={`/?item=${view.id}`}
            onClick={(event: MouseEvent<HTMLAnchorElement>) => {
              if (event.metaKey || event.ctrlKey || event.shiftKey || event.button) return;
              event.preventDefault();
              openItem(view.id);
            }}
          >
            {view.name}
          </a>{" "}
          <small className="muted">#{view.id}</small>
        </>
      );
  }
}

function ChanceText({ chance, label }: { chance: Chance; label: string }) {
  if (chance.state === "weighted")
    return (
      <>
        <strong>{chance.percent}</strong>{" "}
        <small className="muted">
          （{chance.fraction}
          {chance.note ? `，${chance.note}` : ""}，推算、非公告）
        </small>
      </>
    );
  if (chance.state === "unknown")
    return <span className="muted">{label}未知（权重缺失或分母读不出）</span>;
  return null;
}

/** The facts-list line for the header icon: same states and wording as the icon's tooltip. */
function IconFact({ style }: { style: BeautyStyle }) {
  const view = useIcon({
    kind: "frame",
    resourceId: style.icon.resourceId,
    index: style.icon.index,
  });
  return view.status === "ok" ? (
    <dd data-icon-fact="ok">已显示</dd>
  ) : (
    <dd className="muted" data-icon-fact={view.status}>
      {placeholderText(view, "图标未接入")}
    </dd>
  );
}

function StyleDetail({
  style,
  nameOf,
  openItem,
  back,
}: {
  style: BeautyStyle;
  nameOf: (id: number) => string | null;
  openItem: (id: number) => void;
  back: () => void;
}) {
  const chance = styleChance(style);
  const colors = colorRows(style);
  const showColorChance = colors.some((row) => row.chance?.state === "weighted");
  const dye = style.randomColorItem
    ? refView(style.randomColorItem, nameOf)
    : null;
  return (
    <div className="detail-inner beauty-detail">
      <button className="button back-button" onClick={back}>
        <ArrowLeft />
        返回列表
      </button>
      <header className="detail-heading">
        <GameIcon
          target={{ kind: "frame", resourceId: style.icon.resourceId, index: style.icon.index }}
          placeholder={<ImageOff />}
          unconnectedText="图标未接入"
          className="beauty-icon"
        />
        <div>
          <p className="category-path">美容美发 › {partLabel(style.position)}</p>
          <h2 id="detail-title" tabIndex={-1}>
            {style.name ?? "款式名称未收录"}
          </h2>
          <dl className="beauty-facts">
            <div>
              <dt>部位</dt>
              <dd>{partLabel(style.position)}</dd>
            </div>
            <div>
              <dt>等级</dt>
              <dd>{levelText(style)}</dd>
            </div>
            <div>
              <dt>性别</dt>
              <dd>{genderText(style)}</dd>
            </div>
            {chance.state !== "noWeight" && (
              <div>
                <dt>随机到这款</dt>
                <dd>
                  <ChanceText chance={chance} label="概率" />
                </dd>
              </div>
            )}
            <div>
              <dt>时尚分</dt>
              <dd>
                {style.shiningHairDisplayScore === null ? (
                  <span className="muted">资料未接入</span>
                ) : (
                  style.shiningHairDisplayScore
                )}
              </dd>
            </div>
            <div>
              <dt>款式编号</dt>
              <dd>#{style.id}</dd>
            </div>
            <div>
              <dt>图标</dt>
              <IconFact style={style} />
            </div>
          </dl>
        </div>
      </header>
      <div className="detail-body">
        <section aria-labelledby="beauty-colors-title">
          <h3 id="beauty-colors-title">
            {style.colors.length ? `颜色 ${style.colors.length} 种` : "颜色：单色"}
          </h3>
          <ul className="beauty-rows">
            {colors.map((row) => (
              <li key={row.key}>
                <span className="beauty-row-name">{row.label}</span>
                <span className="beauty-row-item">
                  <RefText view={refView(row.ref, nameOf)} openItem={openItem} />
                </span>
                {showColorChance && row.chance && (
                  <span className="beauty-row-chance">
                    <ChanceText chance={row.chance} label="颜色概率" />
                  </span>
                )}
              </li>
            ))}
          </ul>
          {(showColorChance || chance.state === "weighted") && (
            <p className="muted" id="beauty-draw-note">
              {DRAW_NOTE}
            </p>
          )}
        </section>
        <section aria-labelledby="beauty-activation-title">
          <h3 id="beauty-activation-title">美容店激活</h3>
          {activations(style).map((entry) => (
            <div className="beauty-activation" key={entry.key}>
              <h4>{entry.label}</h4>
              {entry.tickets.length ? (
                <ul>
                  {entry.tickets.map((ticket) => (
                    <li key={ticket.slot}>
                      <RefText view={refView(ticket.item, nameOf)} openItem={openItem} />{" "}
                      × {ticket.count}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted">没有激活券</p>
              )}
              {entry.kind === "unverified" && (
                <p className="muted">两项是都要还是任选一未证</p>
              )}
            </div>
          ))}
        </section>
        {dye && (
          <section>
            <p className="beauty-dye">
              随机染色需要：<RefText view={dye} openItem={openItem} />
            </p>
          </section>
        )}
      </div>
    </div>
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
  const byStyle = useMemo(
    () => new Map((styles ?? []).map((style) => [style.id, style])),
    [styles],
  );
  const byItem = useMemo(() => new Map(items.map((item) => [item.id, item.name])), [items]);
  const nameOf = (id: number) => byItem.get(String(id)) ?? null;
  const requested = params.get("style");
  const selected = requested && /^[1-9]\d*$/.test(requested) ? byStyle.get(Number(requested)) : undefined;
  const query = beautyQuery(params);
  // A shared link to one style opens on that style's own tab.
  const part = selected ? partKeyOf(selected.position) : query.part;
  const active = { ...query, part, ...(hasLevelAndColor(part) ? {} : { levels: [], color: "" as const }) };
  const filtered = useMemo(
    () => (styles ? filterStyles(styles, active) : []),
    [styles, active.part, active.q, active.levels.join(","), active.color, active.gender],
  );
  const levels = useMemo(() => (styles ? levelOptions(styles, part) : []), [styles, part]);
  const partCounts = useMemo(
    () =>
      Object.fromEntries(
        BEAUTY_PARTS.map((entry) => [
          entry.key,
          (styles ?? []).filter((style) => style.position === entry.position).length,
        ]),
      ) as Record<PartKey, number>,
    [styles],
  );
  const page = pageState(params, filtered.length, "b", SIZES);

  // Search box: same debounce and IME handling as the item search.
  const [draft, setDraft] = useState(query.q);
  const [composing, setComposing] = useState(false);
  const latestUpdate = useRef(update);
  latestUpdate.current = update;
  useEffect(() => setDraft(query.q), [query.q]);
  useEffect(() => {
    if (composing || draft === query.q) return;
    const timer = setTimeout(
      () => latestUpdate.current({ q: draft, bpage: "1" }),
      220,
    );
    return () => clearTimeout(timer);
  }, [draft, composing, query.q]);
  useEffect(() => {
    if (selected)
      document.getElementById("detail-title")?.focus({ preventScroll: true });
  }, [selected?.id]);
  useEffect(() => {
    const previous = document.title;
    document.title = "美容美发 · 彩虹岛手札";
    return () => {
      document.title = previous;
    };
  }, []);

  const filter = (patch: Patch) => update({ ...patch, bpage: "1" });
  const choosePart = (key: PartKey) =>
    update({
      part: key === "hair" ? null : key,
      lv: null,
      color: null,
      style: null,
      bpage: "1",
    });
  const onTabKey = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const next = BEAUTY_PARTS[(index + step + BEAUTY_PARTS.length) % BEAUTY_PARTS.length];
    choosePart(next.key);
    document.getElementById(`beauty-tab-${next.key}`)?.focus();
  };
  const select = (id: number) => {
    update({ style: String(id) }, true);
    if (innerWidth < 1280) window.scrollTo(0, 0);
  };
  const leave = () => {
    if (history.state?.journal?.depth) history.back();
    else {
      update({ style: null });
      window.scrollTo(0, 0);
    }
  };
  const openItem = (id: number) => update(viewPatch(params, { item: String(id) }), true);

  const notice = !manifest
    ? statusText
    : rules.status === "ready"
      ? `已接入 ${count(styles!.length)} 款美容美发款式：发型 ${count(partCounts.hair)}、表情 ${count(partCounts.face)}、皮肤 ${count(partCounts.skin)}。`
      : rules.status === "loading"
        ? "正在读取美容美发资料…"
        : rules.status === "error"
          ? "美容美发资料加载失败"
          : rules.status === "absent"
            ? "此资料包没有美容美发款式"
            : "资料未接入";
  const unavailable = !manifest ? (
    itemsUnavailable
  ) : rules.status === "loading" ? (
      <Loading />
    ) : rules.status === "error" ? (
      <Empty title="美容美发资料加载失败" error action={<Retry onClick={rules.retry} />}>
        {rules.error}
      </Empty>
    ) : rules.status === "absent" ? (
      <Empty title="此资料包没有美容美发款式" />
    ) : (
      <Empty title="资料未接入" />
    );
  const levelled = hasLevelAndColor(part);
  return (
    <main
      id="main-content"
      data-data-version={manifest?.dataVersion}
      className={`site-content${selected ? " has-detail" : ""}`}
    >
      <div className="data-notice">
        <div className="data-feedback">
          <p id="data-status" role="status">
            {notice}
          </p>
          <p className="data-coverage">{statusText}</p>
          {rules.status === "error" && <p role="alert">{rules.error}</p>}
        </div>
      </div>
      <section className="search-area" aria-label="美容美发搜索与筛选">
        <div className="page-heading">
          <h1>美容美发</h1>
          <p>搜索发型、表情、皮肤款式，查看颜色、概率与激活券。</p>
        </div>
        <div className="detail-tabs beauty-tabs" role="tablist" aria-label="美容美发分类">
          {BEAUTY_PARTS.map((entry, index) => (
            <button
              key={entry.key}
              id={`beauty-tab-${entry.key}`}
              role="tab"
              aria-selected={part === entry.key}
              aria-controls="beauty-results"
              tabIndex={part === entry.key ? 0 : -1}
              onClick={() => choosePart(entry.key)}
              onKeyDown={(event) => onTabKey(event, index)}
            >
              {entry.label}
              {styles && <small> {count(partCounts[entry.key])}</small>}
            </button>
          ))}
        </div>
        <fieldset className="beauty-filters" disabled={!styles} aria-describedby="data-status">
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
          <div className="beauty-controls">
            <label className="select-label">
              性别
              <select
                aria-label="性别筛选"
                value={active.gender}
                onChange={(event) => filter({ gender: event.target.value })}
              >
                <option value="">全部</option>
                <option value="1">男（含不限）</option>
                <option value="2">女（含不限）</option>
              </select>
            </label>
            {levelled ? (
              <>
                <label className="select-label">
                  颜色
                  <select
                    aria-label="颜色筛选"
                    value={active.color}
                    onChange={(event) => filter({ color: event.target.value })}
                  >
                    <option value="">全部</option>
                    <option value="multi">多色</option>
                    <option value="single">单色</option>
                  </select>
                </label>
                <fieldset className="beauty-levels">
                  <legend>等级</legend>
                  {levels.map((level) => (
                    <CheckLabel
                      key={level.key}
                      checked={active.levels.includes(level.key)}
                      onChange={(checked) =>
                        filter({
                          lv:
                            (checked
                              ? [...active.levels, level.key]
                              : active.levels.filter((key) => key !== level.key)
                            ).join(",") || null,
                        })
                      }
                    >
                      {level.label}
                    </CheckLabel>
                  ))}
                </fieldset>
              </>
            ) : (
              <p className="muted">皮肤只按名称和性别筛选。</p>
            )}
          </div>
        </fieldset>
      </section>
      <div className="workspace">
        <section
          className="results-panel"
          id="beauty-results"
          role="tabpanel"
          aria-labelledby={`beauty-tab-${part}`}
        >
          <div className="results-heading">
            <h2>
              款式 <span>{styles ? count(filtered.length) : "-"}</span>
            </h2>
          </div>
          {!styles ? (
            unavailable
          ) : (
            <>
              <div className="item-results">
                {filtered.slice(page.start, page.start + page.size).map((style) => (
                  <button
                    key={style.id}
                    id={`beauty-link-${style.id}`}
                    data-style-id={style.id}
                    className={`item-result${selected?.id === style.id ? " selected" : ""}`}
                    aria-current={selected?.id === style.id ? "true" : undefined}
                    onClick={() => select(style.id)}
                  >
                    <GameIcon
                      target={{ kind: "frame", resourceId: style.icon.resourceId, index: style.icon.index }}
                      placeholder={<ImageOff />}
                      unconnectedText="图标未接入"
                      className="beauty-icon"
                      decorative
                    />
                    <span className="result-copy">
                      <span className="game-name">{style.name ?? "款式名称未收录"}</span>
                      <small>
                        {genderText(style)} · {levelText(style)} · {colorCountText(style)} · #{style.id}
                      </small>
                    </span>
                    <ChevronRight className="result-arrow" />
                  </button>
                ))}
                {!filtered.length && (
                  <Empty title="没有匹配的款式">调整名称、等级、颜色或性别条件后重试。</Empty>
                )}
              </div>
              <Pager
                total={filtered.length}
                params={params}
                update={update}
                prefix="b"
                sizes={SIZES}
                label="款式"
              />
            </>
          )}
        </section>
        <aside className="detail-panel" aria-label="款式详情">
          {selected ? (
            <StyleDetail style={selected} nameOf={nameOf} openItem={openItem} back={leave} />
          ) : (
            <div className="detail-inner">
              {!styles ? (
                <Empty title="资料未接入" />
              ) : requested ? (
                <Empty
                  title="此资料版本未收录该款式"
                  action={
                    <button className="button" onClick={leave}>
                      返回列表
                    </button>
                  }
                >
                  款式编号 #{requested}
                </Empty>
              ) : (
                <Empty title="选择款式查看颜色与激活券" />
              )}
            </div>
          )}
        </aside>
      </div>
    </main>
  );
}
