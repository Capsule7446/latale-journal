import { useEffect, useMemo, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import { CheckLabel, Empty, Loading, Pager, Retry } from "../components";
import { pageState } from "../catalog";
import type { Update } from "../navigation";
import {
  currentCategory,
  isPagedList,
  isWikiNamed,
  labelSourceText,
  needsSearchAux,
  searchCategory,
} from "./quest-catalog";
import type { Category } from "./quest-catalog";
import { useQuestsQuery } from "./use-quests";

/** URL keys of this page; all are removed when leaving the area (see `QUESTS_KEYS`). */
export const QUESTS_KEYS = ["qcat", "qq", "qpage", "qsize", "qpurpose"] as const;
const PAGER = "q";
const SIZES = [10, 20, 40];

/** A category name; Wiki-named ones carry the mark so they are never mistaken for game text. */
function CategoryName({ category }: { category: Category }) {
  return (
    <>
      {category.label}
      {isWikiNamed(category) && (
        <sup className="wiki-mark" title="Wiki 定名：非游戏原文">
          <span aria-hidden="true">Wiki</span>
          <span className="visually-hidden">（Wiki 定名）</span>
        </sup>
      )}
    </>
  );
}

function CategoryBar({
  categories,
  selected,
  select,
}: {
  categories: Category[];
  selected: Category;
  select: (key: string) => void;
}) {
  return (
    <>
      <nav className="quest-categories" aria-label="任务大类">
        {categories.map((category) => (
          <button
            key={category.id}
            id={`quest-cat-${category.key}`}
            type="button"
            className="quest-category"
            aria-pressed={category.id === selected.id}
            onClick={() => select(category.key)}
          >
            <CategoryName category={category} />
          </button>
        ))}
      </nav>
      <p className="quest-category-note muted">
        带 <sup className="wiki-mark">Wiki</sup> 的大类名称由 Wiki 定名，不是游戏原文；
        其余取自游戏原文。
      </p>
    </>
  );
}

function SearchBox({
  query,
  category,
  disabled,
  update,
}: {
  query: string;
  category: Category;
  disabled: boolean;
  update: Update;
}) {
  const [draft, setDraft] = useState(query);
  const [composing, setComposing] = useState(false);
  const latestUpdate = useRef(update);
  latestUpdate.current = update;
  useEffect(() => setDraft(query), [query]);
  useEffect(() => {
    if (composing || draft === query) return;
    const timer = setTimeout(
      () => latestUpdate.current({ qq: draft, qpage: null }),
      220,
    );
    return () => clearTimeout(timer);
  }, [draft, composing, query]);
  return (
    <form
      className="search-box"
      role="search"
      onSubmit={(event) => {
        event.preventDefault();
        if (!composing) update({ qq: draft, qpage: null });
      }}
    >
      <Search aria-hidden="true" />
      <input
        id="quest-search"
        disabled={disabled}
        aria-label={`在「${category.label}」内搜索任务`}
        placeholder="任务名 / 任务编号 / 任务链成员名 / 奖励道具名"
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onCompositionStart={() => setComposing(true)}
        onCompositionEnd={(event) => {
          setComposing(false);
          setDraft(event.currentTarget.value);
        }}
      />
      {draft && !disabled && (
        <button
          className="icon-button"
          type="button"
          aria-label="清空搜索"
          onClick={() => {
            setDraft("");
            update({ qq: null, qpage: null });
            document.getElementById("quest-search")?.focus();
          }}
        >
          <X />
        </button>
      )}
    </form>
  );
}

export function QuestsPage({
  params,
  update,
}: {
  params: URLSearchParams;
  update: Update;
}) {
  useEffect(() => {
    const previous = document.title;
    document.title = "任务 · 彩虹岛手札";
    return () => {
      document.title = previous;
    };
  }, []);
  const base = useQuestsQuery("base", async (source) => ({
    manifest: (await source.reader()).manifest,
    categories: await source.all("categories"),
  }));
  const categories = base.status === "ready" ? base.value.categories : undefined;
  const category = categories && currentCategory(categories, params.get("qcat"));
  const paged = !!category && isPagedList(category);
  const query = paged ? (params.get("qq") || "").trim() : "";
  const text = needsSearchAux(query);
  const index = useQuestsQuery("index", (source) => source.all("questIndex"), paged);
  const aux = useQuestsQuery(
    "aux",
    async (source) => ({
      chains: await source.all("chains"),
      items: await source.all("items"),
    }),
    paged && text,
  );
  const labels = useMemo(
    () => new Map((categories ?? []).map((row) => [row.id, row])),
    [categories],
  );
  const indexRows = index.status === "ready" ? index.value : undefined;
  const auxRows = aux.status === "ready" ? aux.value : undefined;
  const found = useMemo(
    () =>
      category && paged && indexRows && (!text || auxRows)
        ? searchCategory(indexRows, category, query, auxRows)
        : undefined,
    [category, paged, indexRows, auxRows, query, text],
  );
  const page = pageState(params, found?.length ?? 0, PAGER, SIZES);
  const showPurpose = params.get("qpurpose") !== "0";
  const manifest = base.status === "ready" ? base.value.manifest : undefined;

  const selectCategory = (key: string) =>
    update({ qcat: key, qq: null, qpage: null });

  const notice = !manifest
    ? base.status === "unconnected"
      ? "资料未接入"
      : base.status === "error"
        ? "任务资料加载失败"
        : "正在读取任务资料…"
    : manifest.scope === "producer-test-subset"
      ? "真实测试子集：只含资料程序抽出的一部分任务，计数与搜索仅限此测试范围，不是全量。"
      : manifest.kind === "workspace-candidate"
        ? "工作区候选资料包，仅供联调，不是正式版本。"
        : `任务资料 ${manifest.gameVersion}`;

  let body;
  if (base.status === "unconnected") body = <Empty title="资料未接入" />;
  else if (base.status === "loading" || base.status === "idle") body = <Loading />;
  else if (base.status === "error")
    body = (
      <Empty title="任务资料加载失败" error action={<Retry onClick={base.retry} />}>
        {base.error}
      </Empty>
    );
  else if (!category) body = <Empty title="此资料包没有任务大类" />;
  else if (!paged)
    body = (
      <Empty title="目录浏览尚未接入">
        「{category.label}」在资料包里有 {category.memberCount.toLocaleString("zh-CN")}{" "}
        个成员；目录浏览与大类内搜索随任务目录页一起开放，现在不显示列表，也不是没有任务。
      </Empty>
    );
  else if (index.status === "error")
    body = (
      <Empty title="任务资料加载失败" error action={<Retry onClick={index.retry} />}>
        {index.error}
      </Empty>
    );
  else if (aux.status === "error")
    body = (
      <Empty title="搜索资料加载失败" error action={<Retry onClick={aux.retry} />}>
        {aux.error}
      </Empty>
    );
  else if (!found) body = <Loading />;
  else
    body = (
      <>
        <ol className="quest-results" aria-label={`${category.label}任务`}>
          {found.slice(page.start, page.start + page.size).map((row) => (
            <li
              key={row.id}
              id={`quest-row-${row.id}`}
              data-quest-id={row.id}
              className="quest-result"
            >
              <span className="game-name">{row.name}</span>
              <small>
                #{row.id} · 所属大类：
                {row.categories.map((id, at) => {
                  const owner = labels.get(id);
                  return owner ? (
                    <span key={id}>
                      {at > 0 && "、"}
                      <CategoryName category={owner} />
                    </span>
                  ) : null;
                })}
              </small>
              {showPurpose && row.purpose.state === "present" && (
                <p className="quest-purpose">{row.purpose.value}</p>
              )}
            </li>
          ))}
        </ol>
        {!found.length && (
          <Empty title="没有匹配的任务">
            在「{category.label}」内调整任务名、编号、任务链成员名或奖励道具名后重试。
          </Empty>
        )}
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

  return (
    <main
      id="main-content"
      className="site-content quests-page"
      data-data-version={manifest?.dataVersion}
    >
      <div className="data-notice">
        <div className="data-feedback">
          <p id="data-status" role="status">
            {notice}
          </p>
        </div>
        {base.status === "error" && (
          <button className="button" onClick={base.retry}>
            重试
          </button>
        )}
      </div>
      <section className="search-area" aria-label="任务搜索">
        <div className="page-heading">
          <h1>任务</h1>
          <p>按大类浏览，搜索只在当前大类内进行。</p>
        </div>
        {categories && category && (
          <>
            <CategoryBar
              categories={categories}
              selected={category}
              select={selectCategory}
            />
            <SearchBox
              query={paged ? params.get("qq") || "" : ""}
              category={category}
              disabled={!paged}
              update={update}
            />
            <div className="search-scopes">
              {paged && (
                <CheckLabel
                  checked={showPurpose}
                  onChange={(value) => update({ qpurpose: value ? null : "0" })}
                >
                  显示原目的摘要
                </CheckLabel>
              )}
              {!paged && (
                <span className="muted">目录浏览尚未接入，搜索暂不可用。</span>
              )}
            </div>
          </>
        )}
      </section>
      <section className="quests-panel" aria-label="任务列表">
        {category && (
          <div className="results-heading">
            <h2>
              <CategoryName category={category} />
              <span>
                {paged && found
                  ? `${query ? "命中" : "成员"} ${found.length.toLocaleString("zh-CN")}`
                  : `成员 ${category.memberCount.toLocaleString("zh-CN")}`}
              </span>
            </h2>
            <small>标签来源：{labelSourceText(category)}</small>
          </div>
        )}
        {category && category.unresolvedReferenceCount > 0 && (
          <p className="quest-unresolved muted">
            目录里有 {category.unresolvedReferenceCount.toLocaleString("zh-CN")}{" "}
            个编号在资料包里没有对应任务：它们不是成员，也不能说是已删除。
          </p>
        )}
        {body}
      </section>
    </main>
  );
}
