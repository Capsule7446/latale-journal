import { useDeferredValue, useEffect, useMemo } from "react";
import { PackageOpen } from "lucide-react";
import { Button } from "react-aria-components";
import { filterItems, pageState } from "./catalog";
import type { Manifest } from "../contracts/items-v1/types.d.ts";
import { Empty, Loading, Retry } from "./components";
import { FilterPanel, FilterToggle, SearchBar } from "./Filters";
import { GameIcon } from "./icons/GameIcon";
import { ItemCatalogContext } from "./item-catalog";
import { categoryPath } from "./item-data";
import type { Item } from "./item-data";
import { DetailBar, ItemDetailCard } from "./ItemDetailCard";
import { ItemDetails } from "./ItemDetails";
import { ItemPager } from "./ItemPager";
import { useCellPreview } from "./ItemPreview";
import type { ItemsRelease } from "./load-items";
import type { Update } from "./navigation";
import { useShell } from "./shell/shell-context";

type Data = {
  status: "unconnected" | "loading" | "ready" | "error";
  release?: ItemsRelease;
  error?: string;
  retry: () => void;
};

const count = (value: number) => value.toLocaleString("zh-CN");

/** 状态行：已接入条数与游戏版本；读取中、失败、没接资料各写各的，没有值写「—」。 */
function statusOf(data: Data) {
  const coverage = data.release?.manifest.coverage;
  if (data.status === "unconnected") return "—";
  if (data.status === "loading")
    return data.release ? "正在检查资料更新…" : "正在读取资料…";
  if (data.status === "error")
    return data.release ? "更新失败，继续显示已验证资料。" : "资料加载失败";
  if (!coverage) return "—";
  return coverage.kind === "producer-test-subset"
    ? `真实测试子集：${count(coverage.count)} / ${count(coverage.fullPublicCount)} 条`
    : `已接入 ${count(coverage.count)} 条基础道具`;
}

function StatusRow({ data }: { data: Data }) {
  const { gameVersion, openSettings } = useShell();
  const showVersion = data.status === "ready" && !!gameVersion;
  return (
    <div className="items-status">
      <p id="data-status" role="status">
        <span className="status-dot" aria-hidden="true" />
        {statusOf(data)}
        {showVersion && (
          <>
            {" "}
            ·{" "}
            <Button
              className="version-link"
              onPress={() => openSettings("data-version")}
            >
              {gameVersion}
            </Button>
          </>
        )}
      </p>
      {data.release && data.error && <p role="alert">{data.error}</p>}
      {data.release && data.status !== "unconnected" && (
        <Button
          className="status-action"
          isDisabled={data.status === "loading"}
          onPress={data.retry}
        >
          {data.status === "error" ? "重试" : "检查资料更新"}
        </Button>
      )}
    </div>
  );
}

function ItemCell({
  item,
  manifest,
  selected,
  onSelect,
}: {
  item: Item;
  manifest: Manifest | undefined;
  selected: boolean;
  onSelect: (id: string) => void;
}) {
  const path = categoryPath(item);
  const preview = useCellPreview<HTMLButtonElement>(item, manifest);
  const cell = (
    <button
      type="button"
      ref={preview.ref}
      id={`item-link-${item.id}`}
      data-item-id={item.id}
      className={`item-cell${selected ? " selected" : ""}`}
      aria-current={selected ? "true" : undefined}
      {...preview.props}
      onClick={() => {
        preview.props.onClick();
        onSelect(item.id);
      }}
    >
      <span className="item-cell-face">
        <GameIcon
          className="cell-icon"
          target={{ kind: "item", id: Number(item.id) }}
          placeholder={<PackageOpen />}
          unconnectedText="图标资料未接入"
          decorative
        />
        <span className="item-cell-name game-name" title={item.name}>
          {item.name}
        </span>
        <span className="item-cell-tag" title={path}>
          {path}
        </span>
      </span>
    </button>
  );
  return (
    <>
      {cell}
      {preview.node}
    </>
  );
}

function GridSkeleton() {
  return (
    <div
      className="item-grid item-grid-loading"
      role="status"
      aria-label="正在读取资料"
    >
      {Array.from({ length: 12 }, (_, index) => (
        <span className="item-cell-skeleton" key={index} aria-hidden="true" />
      ))}
    </div>
  );
}

/**
 * 道具图鉴列表（#56）：搜索、H24 筛选面板、道具格、分页。详情（#57）是盖在列表上的弹出卡，手机是整页。
 * 长度由分页封顶（每页最多 40 格），不需要虚拟滚动。
 */
export function ItemsPage({
  data,
  items,
  byId,
  params,
  update,
  back,
}: {
  data: Data;
  items: Item[];
  byId: Map<string, Item>;
  params: URLSearchParams;
  update: Update;
  back: () => void;
}) {
  const requestedId = params.get("item");
  const selected = requestedId ? byId.get(requestedId) : undefined;
  const catalog = useMemo(
    () => ({ byId, manifest: data.release?.manifest }),
    [byId, data.release?.manifest],
  );
  const search = useDeferredValue(params.toString());
  const listParams = useMemo(() => new URLSearchParams(search), [search]);
  const filtered = useMemo(() => filterItems(items, listParams), [items, listParams]);
  const page = pageState(listParams, filtered.length);
  // 面板开合记在网址里：刷新、后退都能还原。
  const panelOpen = params.get("filters") === "1";
  useEffect(() => {
    if (selected)
      document.getElementById("detail-title")?.focus({ preventScroll: true });
  }, [selected?.id]);
  // 详情是盖在列表上的弹出卡／整页：列表不动，页码、滚动和焦点自然还在。
  const selectItem = (id: string) => {
    update({ item: id, tab: null, "open-routes": null }, true);
  };
  const release = data.release;
  const body = !release ? (
    data.status === "loading" ? (
      <GridSkeleton />
    ) : data.status === "error" ? (
      <Empty title="资料加载失败" error action={<Retry onClick={data.retry} />}>
        {data.error}
      </Empty>
    ) : (
      <div className="items-placeholder" role="status">
        —
      </div>
    )
  ) : filtered.length ? (
    <div className="item-grid" aria-busy={search !== params.toString()}>
      {filtered.slice(page.start, page.start + page.size).map((item) => (
        <ItemCell
          key={item.id}
          item={item}
          manifest={release.manifest}
          selected={selected?.id === item.id}
          onSelect={selectItem}
        />
      ))}
    </div>
  ) : (
    <Empty title="没有匹配的道具" />
  );
  return (
    <ItemCatalogContext.Provider value={catalog}>
    <main
      id="main-content"
      data-data-version={release?.manifest.dataVersion}
      className="site-content items-page"
    >
      <section className="items-head" aria-label="搜索与筛选">
        <h1>道具图鉴</h1>
        <StatusRow data={data} />
        <div className="items-bar">
          <SearchBar
            params={release ? params : new URLSearchParams()}
            update={update}
            disabled={!release}
          />
          <FilterToggle
            items={items}
            params={params}
            open={panelOpen && !!release}
            disabled={!release}
            onToggle={() => update({ filters: panelOpen ? null : "1" })}
          />
        </div>
        {release && panelOpen && (
          <FilterPanel items={items} params={params} update={update} />
        )}
      </section>
      <div className="items-workspace">
        <section
          id="items-results"
          className="items-results"
          aria-label="道具搜索结果"
        >
          <p className="items-count">
            共 {release ? count(filtered.length) : "—"} 条
          </p>
          {body}
          {release && filtered.length > 0 && (
            <ItemPager params={listParams} total={filtered.length} update={update} />
          )}
        </section>
      </div>
      {requestedId && (
        <ItemDetailCard onClose={back} scrollKey={requestedId}>
          {selected ? (
            <ItemDetails
              item={selected}
              manifest={release?.manifest}
              params={params}
              update={update}
              back={back}
            />
          ) : (
            <div className="detail-inner">
              <DetailBar onClose={back} />
              {!release ? (
                data.status === "loading" ? (
                  <Loading />
                ) : (
                  <Empty title="—" />
                )
              ) : (
                // 未收录的编号：只写编号和返回，不改写地址（评审记录第三节）。
                <Empty
                  title="此资料版本未收录该编号"
                  action={
                    <button className="button" onClick={back}>
                      返回列表
                    </button>
                  }
                >
                  编号 #{requestedId}
                </Empty>
              )}
            </div>
          )}
        </ItemDetailCard>
      )}
    </main>
    </ItemCatalogContext.Provider>
  );
}
