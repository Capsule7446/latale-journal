import { useDeferredValue, useEffect, useMemo } from "react";
import { ChevronRight, PackageOpen } from "lucide-react";
import { BeautyPage } from "./BeautyPage";
import { BondPage } from "./bond/BondPage";
import { Empty, Loading, Pager, Retry } from "./components";
import { KIND_BY_AREA } from "./fashion/categories";
import { FashionPage } from "./FashionPage";
import { Filters } from "./Filters";
import { HomePage } from "./HomePage";
import { ItemDetails } from "./ItemDetails";
import { GameIcon } from "./icons/GameIcon";
import { useDetailExpanded } from "./detail-layout";
import { ItemCatalogContext } from "./item-catalog";
import { categoryLabel } from "./item-data";
import type { Item } from "./item-data";
import { filterItems, pageState } from "./catalog";
import { useNavigation } from "./navigation";
import { QuestsPage } from "./quests/QuestsPage";
import { resolveArea } from "./shell/features";
import { Shell } from "./shell/Shell";
import { useItems } from "./use-items";

const NO_ITEMS: Item[] = [];
/**
 * 页面分发：`resolveArea`（`shell/features.ts`）从网址读出当前功能，外壳（顶栏、全部功能、底栏、
 * 页脚、设置）在 `shell/Shell.tsx`。新功能页在下面的分支里接上，并在 `features.ts` 里设为已上线。
 */
export function App() {
  const { params, update, back } = useNavigation();
  const data = useItems();
  const items = data.release?.items ?? NO_ITEMS;
  const area = resolveArea(params);
  const requestedId = params.get("item");
  const byId = useMemo(
    () => new Map(items.map((item) => [item.id, item])),
    [items],
  );
  const selected = requestedId ? byId.get(requestedId) : undefined;
  // 任务详情里的道具链接：道具资料读到并含该道具才生成，读不到时只留文字。
  const hasItem = useMemo(
    () => (data.release ? (id: number) => byId.has(String(id)) : undefined),
    [data.release, byId],
  );
  const [expanded] = useDetailExpanded();
  const catalog = useMemo(
    () => ({ byId, manifest: data.release?.manifest }),
    [byId, data.release?.manifest],
  );
  const search = useDeferredValue(params.toString());
  const filtered = useMemo(
    () => (area === "items" ? filterItems(items, new URLSearchParams(search)) : NO_ITEMS),
    [items, search, area],
  );
  const page = pageState(params, filtered.length);
  const coverage = data.release?.manifest.coverage;
  const coverageText = coverage
    ? coverage.kind === "producer-test-subset"
      ? `真实测试子集：${coverage.count.toLocaleString("zh-CN")} / ${coverage.fullPublicCount.toLocaleString("zh-CN")} 条公开道具，仅搜索此测试范围。`
      : `已接入 ${coverage.count.toLocaleString("zh-CN")} 条基础道具。`
    : "资料未接入";
  const statusText =
    data.status === "unconnected"
      ? "资料未接入"
      : data.status === "loading"
        ? data.release
          ? "正在检查资料更新…"
          : "正在读取资料…"
        : data.status === "error"
          ? data.release
            ? "更新失败，继续显示已验证资料。"
            : "资料加载失败"
          : coverageText;
  useEffect(() => {
    if (selected)
      document.getElementById("detail-title")?.focus({ preventScroll: true });
  }, [selected?.id]);
  const selectItem = (id: string) => {
    update({ item: id, tab: null, "open-routes": null }, true);
    if (innerWidth < 1280) window.scrollTo(0, 0);
  };
  const unavailable =
    data.status === "loading" ? (
      <Loading />
    ) : data.status === "error" ? (
      <Empty title="资料加载失败" error action={<Retry onClick={data.retry} />}>
        {data.error}
      </Empty>
    ) : (
      <Empty title="资料未接入" />
    );
  return (
    <Shell params={params} update={update} items={data.release}>
      {area === "home" ? (
        <HomePage items={data} />
      ) : area === "quests" ? (
        <QuestsPage params={params} update={update} hasItem={hasItem} />
      ) : area === "bond" ? (
        <BondPage
          manifest={data.release?.manifest}
          params={params}
          update={update}
          itemsUnavailable={unavailable}
        />
      ) : area === "beauty" ? (
        <BeautyPage
          items={items}
          manifest={data.release?.manifest}
          params={params}
          update={update}
          statusText={statusText}
          itemsUnavailable={unavailable}
        />
      ) : area in KIND_BY_AREA ? (
        <FashionPage
          key={area}
          kind={KIND_BY_AREA[area]!}
          items={items}
          manifest={data.release?.manifest}
          params={params}
          update={update}
          statusText={statusText}
          itemsUnavailable={unavailable}
        />
      ) : (
        <main
          id="main-content"
          data-data-version={data.release?.manifest.dataVersion}
          className={`site-content${data.release && requestedId ? " has-detail" : ""}${data.release && selected && expanded ? " detail-expanded" : ""}`}
        >
          <div className="data-notice">
            <div className="data-feedback">
              <p id="data-status" role="status">
                {statusText}
              </p>
              {data.release && data.status !== "ready" && (
                <p className="data-coverage">{coverageText}</p>
              )}
              {data.release && data.error && <p role="alert">{data.error}</p>}
            </div>
            {data.status !== "unconnected" && (
              <button
                className="button"
                disabled={data.status === "loading"}
                onClick={data.retry}
              >
                {data.status === "error" ? "重试" : "检查资料更新"}
              </button>
            )}
          </div>
          <fieldset disabled={!data.release} aria-describedby="data-status">
            <Filters
              items={items}
              params={data.release ? params : new URLSearchParams()}
              update={data.release ? update : () => {}}
            />
          </fieldset>
          <div className="workspace">
            <section className="results-panel" aria-label="道具搜索结果">
              <div className="results-heading">
                <h2>
                  资料结果{" "}
                  <span>
                    {data.release
                      ? filtered.length.toLocaleString("zh-CN")
                      : "-"}
                  </span>
                </h2>
              </div>
              {!data.release ? (
                unavailable
              ) : (
                <>
                  <div
                    className="item-results"
                    aria-busy={search !== params.toString()}
                  >
                    {filtered
                      .slice(page.start, page.start + page.size)
                      .map((item) => (
                        <button
                          key={item.id}
                          id={`item-link-${item.id}`}
                          data-item-id={item.id}
                          className={`item-result${selected?.id === item.id ? " selected" : ""}`}
                          aria-current={
                            selected?.id === item.id ? "true" : undefined
                          }
                          onClick={() => selectItem(item.id)}
                        >
                          <GameIcon
                            target={{ kind: "item", id: Number(item.id) }}
                            placeholder={<PackageOpen />}
                            unconnectedText="图标资料未接入"
                            decorative
                          />
                          <span className="result-copy">
                            <span className="game-name">{item.name}</span>
                            <small>
                              #{item.id} · {categoryLabel(item)}
                            </small>
                          </span>
                          <ChevronRight className="result-arrow" />
                        </button>
                      ))}
                    {!filtered.length && (
                      <Empty title="没有匹配的道具">
                        调整名称、编号或分类条件后重试。
                      </Empty>
                    )}
                  </div>
                  <Pager
                    total={filtered.length}
                    params={params}
                    update={update}
                  />
                </>
              )}
            </section>
            <aside className="detail-panel" aria-label="道具详情">
              {selected ? (
                <ItemCatalogContext.Provider value={catalog}>
                  <ItemDetails
                    item={selected}
                    manifest={data.release?.manifest}
                    params={params}
                    update={update}
                    back={back}
                  />
                </ItemCatalogContext.Provider>
              ) : (
                <div className="detail-inner">
                  {!data.release ? (
                    <Empty title="资料未接入" />
                  ) : requestedId ? (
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
                  ) : (
                    <Empty title="选择道具查看原说明" />
                  )}
                </div>
              )}
            </aside>
          </div>
        </main>
      )}
    </Shell>
  );
}
