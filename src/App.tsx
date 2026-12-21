import { useEffect, useMemo } from "react";
import { BeautyPage } from "./BeautyPage";
import { BondPage } from "./bond/BondPage";
import { Empty, Loading, Retry } from "./components";
import { KIND_BY_AREA } from "./fashion/categories";
import { FashionPage } from "./FashionPage";
import { formatCount } from "./format";
import { HomePage } from "./HomePage";
import { ItemsPage } from "./ItemsPage";
import type { Item } from "./item-data";
import { useNavigation } from "./navigation";
import { QuestsPage } from "./quests/QuestsPage";
import { resolveArea } from "./shell/features";
import { Shell } from "./shell/Shell";
import { useItems } from "./use-items";
import { preopenRules } from "./use-reading-rules";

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
  const byId = useMemo(
    () => new Map(items.map((item) => [item.id, item])),
    [items],
  );
  // 任务详情里的道具链接：道具资料读到并含该道具才生成，读不到时只留文字。
  const hasItem = useMemo(
    () => (data.release ? (id: number) => byId.has(String(id)) : undefined),
    [data.release, byId],
  );
  const coverage = data.release?.manifest.coverage;
  const coverageText = coverage
    ? coverage.kind === "producer-test-subset"
      ? `真实测试子集：${formatCount(coverage.count)} / ${formatCount(coverage.fullPublicCount)} 条公开道具，仅搜索此测试范围。`
      : `已接入 ${formatCount(coverage.count)} 条基础道具。`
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
  // 清单一到就开始打开规则包（入口、清单、配对校验），页面要查规则时不用再等这一步。
  useEffect(() => {
    if (data.manifest) preopenRules(data.manifest);
  }, [data.manifest]);
  const itemsCheck = useMemo(
    () => ({ status: data.status, error: data.error, retry: data.retry }),
    [data.status, data.error, data.retry],
  );
  return (
    <Shell
      params={params}
      update={update}
      items={data.release}
      itemsById={byId}
      manifest={data.manifest}
      itemsCheck={itemsCheck}
    >
      {area === "home" ? (
        <HomePage items={data} />
      ) : area === "quests" ? (
        <QuestsPage params={params} update={update} hasItem={hasItem} />
      ) : area === "bond" ? (
        <BondPage
          manifest={data.manifest}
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
        <ItemsPage
          data={data}
          items={items}
          byId={byId}
          params={params}
          update={update}
          back={back}
        />
      )}
    </Shell>
  );
}
