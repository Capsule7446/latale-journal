import { useEffect, useMemo, useState } from "react";
import { Button, Switch, ToggleButton } from "react-aria-components";
import { Empty, Loading, Retry } from "../components";
import { ItemPager } from "../ItemPager";
import { LIST_SIZES, ListHead, ListSearch, ListStatus, useListPage } from "../ListChrome";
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
  const { listParams, page } = useListPage(params, found?.length ?? 0, PAGER);
  // 章／种类芯片在头部区，由目录页面经这个插槽放进来。
  const [chipSlot, setChipSlot] = useState<HTMLElement | null>(null);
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

  // 状态行：「已接入 N 条」（任务索引＋点数任务）和版本；测试子集、候选包仍标出来，不冒充全量。
  const collectionCount = (name: string) =>
    manifest?.collections.find((entry) => entry.name === name)?.count;
  const total =
    collectionCount("questIndex") === undefined || collectionCount("pointMissions") === undefined
      ? undefined
      : collectionCount("questIndex")! + collectionCount("pointMissions")!;
  const joined = total === undefined ? "—" : `已接入 ${total.toLocaleString("zh-CN")} 条`;
  const notice = !manifest
    ? base.status === "unconnected"
      ? "—"
      : base.status === "error"
        ? "任务资料加载失败"
        : "正在读取任务资料…"
    : manifest.scope === "producer-test-subset"
      ? `测试子集 · ${joined}`
      : manifest.kind === "workspace-candidate"
        ? `候选包 · ${joined}`
        : joined;
  const countText = (rows: number) => `共 ${rows.toLocaleString("zh-CN")} 条`;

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
        chipSlot={chipSlot}
        hasItem={hasItem}
      />
    );
  else
    body = (
      <>
        <p className="items-count items-count-bar">
          <span>{countText(found.length)}</span>
          {paged && (
            <Switch
              className="quest-switch"
              isSelected={showPurpose}
              onChange={(value) => update({ qpurpose: value ? null : "0" })}
            >
              摘要
              <span className="quest-switch-track" aria-hidden="true" />
            </Switch>
          )}
        </p>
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
                <small className="quest-id">{row.id}</small>
              </div>
              {showPurpose && row.purpose.state === "present" && (
                <p className="quest-purpose">{row.purpose.value}</p>
              )}
            </li>
          ))}
        </ol>
        {!found.length && <Empty title="没有匹配的任务" />}
        {found.length > 0 && (
          <ItemPager
            total={found.length}
            params={listParams}
            update={update}
            prefix={PAGER}
            sizes={LIST_SIZES}
            label="任务"
          />
        )}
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
      className="site-content items-page quests-page"
      data-data-version={manifest?.dataVersion}
    >
      {detailMode && (
        <DetailModal
          category={detailCategory}
          update={update}
          scrollKey={`${questId ?? ""}`}
        >
          {detail}
        </DetailModal>
      )}
      <ListHead
        title="任务"
        label="任务搜索"
        status={
          <ListStatus
            text={notice}
            version={manifest?.gameVersion}
            action={
              base.status === "error" && (
                <Button className="status-action" onPress={base.retry}>
                  重试
                </Button>
              )
            }
          />
        }
      >
        {categories && category && (
          <>
            <CategoryBar
              categories={categories}
              selected={category}
              select={selectCategory}
            />
            <div className="items-bar">
              <ListSearch
                id="quest-search"
                label={`在「${category.label}」内搜索任务`}
                placeholder={pointList ? "搜索点数任务名称" : "搜索任务名称或编号"}
                value={params.get("qq") || ""}
                onCommit={(next) => update({ qq: next || null, qpage: null })}
              />
            </div>
            <div className="quest-chip-slot" ref={setChipSlot} />
          </>
        )}
      </ListHead>
      <div className="items-workspace">
        <section className="items-results" aria-label="任务列表">
          {body}
        </section>
      </div>
    </main>
  );
}
