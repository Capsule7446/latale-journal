import { useEffect, useMemo, useRef, useState } from "react";
import type { Key, ReactNode } from "react";
import {
  Button,
  Input,
  SearchField,
  ToggleButton,
  ToggleButtonGroup,
} from "react-aria-components";
import { ArrowRight, Search, X } from "lucide-react";
import type { Manifest } from "../../contracts/items-v1/types.d.ts";
import { Empty, Loading, Retry } from "../components";
import type { Update } from "../navigation";
import { useShell } from "../shell/shell-context";
import {
  allRewardItemIds,
  filterSupporters,
  parseRegions,
  regionsParam,
  supporterCountText,
} from "./bond-model";
import type { Supporter } from "./bond-model";
import { BondDetail } from "./BondDetail";
import { DETAIL_KEYS } from "./detail-model";
import { useBondList, useRewardItemNames } from "./use-bond";

const ALL = "all";
const count = (value: number) => value.toLocaleString("zh-CN");

/** 状态行：圆点＋「已接入 N 位支援者」＋可点的版本号（打开资料版本）。没读到写「—」。 */
function StatusRow({ text }: { text: ReactNode }) {
  const { gameVersion, openSettings } = useShell();
  return (
    <p id="data-status" className="bond-status" role="status">
      <i aria-hidden="true" />
      {text}
      {gameVersion && (
        <>
          <span aria-hidden="true">·</span>
          <Button className="version-link" onPress={() => openSettings("data-version")}>
            {gameVersion}
          </Button>
        </>
      )}
    </p>
  );
}

/** 支援者格：头像（占位）、名称、地区标签。只放这三样，没有地区的人不带标签。点开看详情。 */
export function SupporterCell({
  supporter,
  href,
  open,
  select,
}: {
  supporter: Supporter;
  href: string;
  open: boolean;
  select: (personType: number) => void;
}) {
  return (
    <li data-person-type={supporter.personType}>
      <a
        id={`bond-cell-${supporter.personType}`}
        className="bond-cell"
        href={href}
        data-open={open ? "true" : undefined}
        aria-haspopup="dialog"
        onClick={(event) => {
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button) return;
          event.preventDefault();
          select(supporter.personType);
        }}
      >
        <span className="bond-avatar" aria-hidden="true" />
        <span className="bond-name">{supporter.name}</span>
        {supporter.area && <span className="bond-tag">{supporter.area.name}</span>}
      </a>
    </li>
  );
}

export function BondPage({
  manifest,
  params,
  update,
  itemsUnavailable,
}: {
  /** 道具资料版本；规则资料要和它配对，没读到时规则资料也读不了。 */
  manifest: Manifest | undefined;
  params: URLSearchParams;
  update: Update;
  /** 道具资料还在读取、读取失败或没接入时显示的内容。 */
  itemsUnavailable: ReactNode;
}) {
  const list = useBondList(manifest);
  const ready = list.status === "ready" ? list : undefined;
  const regionIds = useMemo(() => ready?.regions.map((region) => region.id) ?? [], [ready]);
  // 地区还没读到时先不丢参数：读到后按已有地区过滤。
  const regions = ready ? parseRegions(params.get("bregion"), regionIds) : [];
  const q = params.get("bq") ?? "";
  const searching = q.trim() !== "";

  const rewardIds = useMemo(
    () => (ready ? allRewardItemIds(ready.rewardItems) : []),
    [ready],
  );
  const itemNames = useRewardItemNames(manifest, rewardIds, searching);
  const shown = useMemo(
    () =>
      ready
        ? filterSupporters(ready.supporters, {
            regions,
            q,
            rewardItems: ready.rewardItems,
            itemNames,
          })
        : [],
    // regions 每次是新数组，用它的串联值做依赖。
    [ready, regions.join(","), q, itemNames],
  );

  // 搜索框：和道具搜索一样，输入法组字时不写网址，停手 220ms 后写。
  const [draft, setDraft] = useState(q);
  const [composing, setComposing] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const latestUpdate = useRef(update);
  latestUpdate.current = update;
  useEffect(() => setDraft(q), [q]);
  useEffect(() => {
    if (composing || draft === q) return;
    const timer = setTimeout(() => latestUpdate.current({ bq: draft || null }), 220);
    return () => clearTimeout(timer);
  }, [draft, composing, q]);
  // 「/」把焦点放到搜索框（不在输入框里时）。
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "/" || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable='true']")) return;
      event.preventDefault();
      input.current?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
  useEffect(() => {
    const previous = document.title;
    document.title = "羁绊 · 彩虹岛手札";
    return () => {
      document.title = previous;
    };
  }, []);

  const chooseRegions = (keys: Set<Key>) => {
    // 「全部」＝没选任何地区：点它清空；选了地区后点「全部」同样清空。
    const clearing = keys.has(ALL) && regions.length > 0;
    const picked = clearing
      ? []
      : [...keys].filter((key) => key !== ALL).map((key) => Number(key));
    update({ bregion: regionsParam(picked) });
  };

  // 详情：`?supporter=<人物类型>`。网址里不认识的人物不开卡；点格子是新一条历史，后退即关闭。
  const requested = params.get("supporter");
  const opened = ready?.supporters.find((supporter) => String(supporter.personType) === requested);
  const openId = opened?.personType;
  const cellHref = (personType: number) => {
    const next = new URLSearchParams(params);
    for (const key of DETAIL_KEYS) next.delete(key);
    next.set("supporter", String(personType));
    return `?${next}`;
  };
  const openSupporter = (personType: number) => {
    update({ supporter: String(personType), lv: null, tab: null, gq: null, gpage: null, gsize: null }, true);
    // 记下这条历史是点格子推出来的：关闭时据此后退，而不是再堆一条。
    history.replaceState(
      { ...history.state, journal: { ...history.state?.journal, bondDialog: true } },
      "",
      location.href,
    );
  };
  const closeDetail = () => {
    const from = openId;
    if (history.state?.journal?.bondDialog) history.back();
    else update(Object.fromEntries(DETAIL_KEYS.map((key) => [key, null])));
    // 关闭后焦点回到原来的格子。
    if (from !== undefined)
      setTimeout(() => document.getElementById(`bond-cell-${from}`)?.focus({ preventScroll: true }), 50);
  };
  // 后退、点外面等其他方式关掉卡时，焦点同样回到格子。
  const wasOpen = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (wasOpen.current !== undefined && openId === undefined) {
      const id = wasOpen.current;
      requestAnimationFrame(() =>
        document.getElementById(`bond-cell-${id}`)?.focus({ preventScroll: true }),
      );
    }
    wasOpen.current = openId;
  }, [openId]);

  const results: ReactNode = !manifest ? (
    itemsUnavailable
  ) : list.status === "loading" ? (
    <Loading />
  ) : list.status === "error" ? (
    <Empty title="资料加载失败" error action={<Retry onClick={list.retry} />}>
      {list.error}
    </Empty>
  ) : list.status !== "ready" ? (
    <Empty title="—" />
  ) : shown.length === 0 ? (
    <Empty title="没有匹配的支援者" />
  ) : (
    <ul className="bond-grid" aria-label="支援者">
      {shown.map((supporter) => (
        <SupporterCell
          key={supporter.personType}
          supporter={supporter}
          href={cellHref(supporter.personType)}
          open={supporter.personType === openId}
          select={openSupporter}
        />
      ))}
    </ul>
  );

  const statusText = ready
    ? `已接入 ${count(ready.supporters.length)} 位支援者`
    : list.status === "loading" && manifest
      ? "正在读取资料…"
      : list.status === "error"
        ? "资料加载失败"
        : "—";

  return (
    <main
      id="main-content"
      className="bond-page"
      data-data-version={manifest?.dataVersion}
    >
      <section className="bond-head" aria-label="羁绊搜索与筛选">
        <h1>羁绊</h1>
        <StatusRow text={statusText} />
        <form
          className="bond-search"
          role="search"
          onSubmit={(event) => {
            event.preventDefault();
            if (!composing) update({ bq: draft || null });
          }}
        >
          <SearchField
            aria-label="搜索人物名或支援奖励"
            value={draft}
            onChange={setDraft}
            onClear={() => update({ bq: null })}
            isDisabled={!ready}
            className="bond-search-field"
          >
            <Search aria-hidden="true" className="bond-search-icon" />
            <Input
              id="bond-search"
              ref={input}
              placeholder="搜索人物名或支援奖励"
              onCompositionStart={() => setComposing(true)}
              onCompositionEnd={(event) => {
                setComposing(false);
                setDraft(event.currentTarget.value);
              }}
            />
            <Button className="bond-search-clear" aria-label="清空搜索">
              <X aria-hidden="true" />
            </Button>
            <kbd aria-hidden="true">/</kbd>
          </SearchField>
          <button className="bond-search-submit" type="submit" aria-label="搜索" disabled={!ready}>
            <ArrowRight aria-hidden="true" />
          </button>
        </form>
        {ready && (
          <div className="bond-chips-wrap">
            <ToggleButtonGroup
              aria-label="地区"
              className="bond-chips"
              selectionMode="multiple"
              selectedKeys={regions.length ? regions.map(String) : [ALL]}
              onSelectionChange={chooseRegions}
            >
              <ToggleButton id={ALL} className="bond-chip">
                全部
              </ToggleButton>
              {ready.regions.map((region) => (
                <ToggleButton key={region.id} id={String(region.id)} className="bond-chip">
                  {region.name}
                </ToggleButton>
              ))}
            </ToggleButtonGroup>
          </div>
        )}
      </section>
      <section className="bond-results" aria-label="支援者列表">
        {ready && <p className="bond-count">{supporterCountText(shown.length)}</p>}
        {results}
      </section>
      {ready && opened && (
        <BondDetail
          supporter={opened}
          ready={ready}
          manifest={manifest}
          params={params}
          update={update}
          close={closeDetail}
        />
      )}
    </main>
  );
}
