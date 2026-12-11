import { useEffect, useMemo, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import { Switch, ToggleButton } from "react-aria-components";
import { Empty, Loading, Pager, Retry } from "../components";
import { pageState } from "../catalog";
import type { Update } from "../navigation";
import { CategoryName } from "./CategoryName";
import {
  DETAIL_KEYS,
  DetailModal,
  DetailPage,
  useNarrow,
  QuestDetails,
  QuestLink,
  positiveId,
} from "./QuestDetails";
import {
  currentCategory,
  isDirectory,
  isPointList,
  needsSearchAux,
  searchCategory,
} from "./quest-catalog";
import type { Category } from "./quest-catalog";
import { useQuestsQuery } from "./use-quests";
import { searchDirectory } from "./directory-model";
import {
  DIRECTORY_KEYS,
  PointMissionList,
  QuestDirectory,
  ScrollRow,
} from "./QuestDirectory";

/** URL keys of this page; all are removed when leaving the area (see `QUESTS_KEYS`). */
export const QUESTS_KEYS = [
  "qcat",
  "qq",
  "qpage",
  "qsize",
  "qpurpose",
  ...DETAIL_KEYS,
  ...DIRECTORY_KEYS,
] as const;
const PAGER = "q";
const SIZES = [10, 20, 40];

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
    <nav aria-label="任务大类">
      <ScrollRow label="任务大类" className="quest-categories" selectedKey={selected.key}>
        {categories.map((category) => (
          <ToggleButton
            key={category.id}
            id={`quest-cat-${category.key}`}
            className="quest-category"
            isSelected={category.id === selected.id}
            onChange={() => select(category.key)}
          >
            <CategoryName category={category} />
          </ToggleButton>
        ))}
      </ScrollRow>
    </nav>
  );
}

function SearchBox({
  query,
  category,
  placeholder,
  update,
}: {
  query: string;
  category: Category;
  placeholder: string;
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
        aria-label={`在「${category.label}」内搜索任务`}
        placeholder={placeholder}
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
  hasItem,
}: {
  params: URLSearchParams;
  update: Update;
  /** Whether the items package has this item (undefined until it is loaded): decides item links. */
  hasItem?: (id: number) => boolean;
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
  const questId = positiveId(params.get("quest"));
  const detailMode = questId !== null;
  const narrow = useNarrow();
  const directory = !!category && isDirectory(category);
  const pointList = !!category && isPointList(category);
  // Quest categories (everything except the three point-mission ones) read the search index.
  const quest = !!category && !pointList;
  const searchable = quest || pointList;
  // 摘要开关只属于分页列表：目录行只写名称和编号。
  const paged = quest && !directory;
  const query = searchable ? (params.get("qq") || "").trim() : "";
  const text = needsSearchAux(query);
  const index = useQuestsQuery("index", (source) => source.all("questIndex"), quest);
  const catalogs = useQuestsQuery(
    "catalogs",
    (source) => source.all("catalogs"),
    directory,
  );
  const aux = useQuestsQuery(
    "aux",
    async (source) => ({
      chains: await source.all("chains"),
      items: await source.all("items"),
    }),
    quest && text,
  );
  const labels = useMemo(
    () => new Map((categories ?? []).map((row) => [row.id, row])),
    [categories],
  );
  const indexRows = index.status === "ready" ? index.value : undefined;
  const auxRows = aux.status === "ready" ? aux.value : undefined;
  const found = useMemo(
    () =>
      category && quest && indexRows && (!text || auxRows)
        ? searchCategory(indexRows, category, query, auxRows)
        : undefined,
    [category, quest, indexRows, auxRows, query, text],
  );
  const questsById = useMemo(
    () => new Map((indexRows ?? []).map((row) => [row.id, row])),
    [indexRows],
  );
  const catalog =
    category && catalogs.status === "ready"
      ? catalogs.value.find((row) => row.id === category.id)
      : undefined;
  const hits = useMemo(
    () => (query && found ? new Set(found.map((row) => row.id)) : null),
    [query, found],
  );
  const directoryView = useMemo(
    () => (catalog && hits ? searchDirectory(catalog, hits) : null),
    [catalog, hits],
  );
  const page = pageState(params, found?.length ?? 0, PAGER, SIZES);
  const showPurpose = params.get("qpurpose") !== "0";
  const manifest = base.status === "ready" ? base.value.manifest : undefined;

  const selectCategory = (key: string) =>
    update({
      qcat: key,
      qq: null,
      qpage: null,
      qg: null,
      qs: null,
      qsel: null,
      qopen: null,
    });

  const headingCount = query
    ? `命中 ${(directoryView ? directoryView.rows : (found?.length ?? 0)).toLocaleString("zh-CN")}`
    : `成员 ${category?.memberCount.toLocaleString("zh-CN")}`;
  // 状态行只放范围标签和版本；测试子集、候选包仍标出来，不冒充全量。
  const notice = !manifest
    ? base.status === "unconnected"
      ? "—"
      : base.status === "error"
        ? "任务资料加载失败"
        : "正在读取任务资料…"
    : manifest.scope === "producer-test-subset"
      ? `测试子集 · 任务资料 ${manifest.gameVersion}`
      : manifest.kind === "workspace-candidate"
        ? `候选包 · 任务资料 ${manifest.gameVersion}`
        : `任务资料 ${manifest.gameVersion}`;

  let body;
  if (base.status === "unconnected") body = <Empty title="—" />;
  else if (base.status === "loading" || base.status === "idle") body = <Loading />;
  else if (base.status === "error")
    body = (
      <Empty title="任务资料加载失败" error action={<Retry onClick={base.retry} />}>
        {base.error}
      </Empty>
    );
  else if (!category) body = <Empty title="此资料包没有任务大类" />;
  else if (pointList)
    body = (
      <PointMissionList
        category={category}
        query={query}
        params={params}
        update={update}
        hasItem={hasItem}
      />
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
  else if (directory && catalogs.status === "error")
    body = (
      <Empty title="任务目录加载失败" error action={<Retry onClick={catalogs.retry} />}>
        {catalogs.error}
      </Empty>
    );
  else if (!found || (directory && catalogs.status !== "ready")) body = <Loading />;
  else if (directory)
    body = (
      <QuestDirectory
        category={category}
        catalog={catalog}
        quests={questsById}
        search={directoryView}
        params={params}
        update={update}
        hasItem={hasItem}
      />
    );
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
              <div className="quest-result-head">
                <QuestLink
                  id={row.id}
                  categoryKey={category.key}
                  update={update}
                  fromList
                  className="game-name quest-link"
                  elementId={`quest-link-${row.id}`}
                >
                  {row.name}
                </QuestLink>
                <span className="quest-tags">
                  {row.categories.map((id) => {
                    const owner = labels.get(id);
                    return owner ? (
                      <span key={id} className="quest-tag">
                        <CategoryName category={owner} />
                      </span>
                    ) : null;
                  })}
                </span>
                <small className="quest-id">#{row.id}</small>
              </div>
              {showPurpose && row.purpose.state === "present" && (
                <p className="quest-purpose">{row.purpose.value}</p>
              )}
            </li>
          ))}
        </ol>
        {!found.length && <Empty title="没有匹配的任务" />}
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

  const detailCategory =
    categories?.find((row) => row.key === params.get("qcat")) ?? category ?? undefined;
  const detail =
    detailMode &&
    (base.status === "ready" && categories ? (
      <QuestDetails
        id={questId!}
        params={params}
        update={update}
        categories={categories}
        hasItem={hasItem}
      />
    ) : (
      body
    ));

  // Phone: the detail is a page of its own inside the shell, not a layer over the list (C14).
  if (detailMode && narrow)
    return (
      <main
        id="main-content"
        className="site-content quests-page"
        data-detail="page"
        data-data-version={manifest?.dataVersion}
      >
        <DetailPage category={detailCategory} update={update} scrollKey={`${questId ?? ""}`}>
          {detail}
        </DetailPage>
      </main>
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
      {detailMode && (
        <DetailModal
          category={detailCategory}
          update={update}
          scrollKey={`${questId ?? ""}`}
        >
          {detail}
        </DetailModal>
      )}
      <section className="search-area" aria-label="任务搜索">
        <div className="page-heading">
          <h1>任务</h1>
        </div>
        {categories && category && (
          <>
            <CategoryBar
              categories={categories}
              selected={category}
              select={selectCategory}
            />
            <div className="quest-toolbar">
              <SearchBox
                query={params.get("qq") || ""}
                category={category}
                placeholder={pointList ? "点数任务名" : "任务名／编号／任务链／奖励道具"}
                update={update}
              />
              {paged && (
                <Switch
                  className="quest-switch"
                  isSelected={showPurpose}
                  onChange={(value) => update({ qpurpose: value ? null : "0" })}
                >
                  <span className="quest-switch-track" aria-hidden="true" />
                  摘要
                </Switch>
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
                {headingCount}
              </span>
            </h2>
          </div>
        )}
        {body}
      </section>
    </main>
  );
}
