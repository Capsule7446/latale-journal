import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent, Key } from "react";
import { flushSync } from "react-dom";
import {
  Button,
  Dialog,
  Heading,
  Input,
  Link,
  Modal,
  ModalOverlay,
  SearchField,
  TabPanel,
  Tabs,
  ToggleButton,
  ToggleButtonGroup,
} from "react-aria-components";
import { ChevronLeft, ChevronRight, PackageOpen, Printer, Search, X } from "lucide-react";
import type { Manifest } from "../../contracts/items-v1/types.d.ts";
import { Empty, Loading, Retry } from "../components";
import { GameIcon } from "../icons/GameIcon";
import { SegmentedTab, SegmentedTabList } from "../SegmentedTabs";
import type { Update } from "../navigation";
import type { Supporter } from "./bond-model";
import {
  GIFT_SIZES,
  buffEffects,
  clampPage,
  durationText,
  effectParameterText,
  filterGifts,
  giftSize,
  giftsOf,
  pageCount,
  pageWindow,
  percentText,
  pickLevel,
  pickTab,
  quantityText,
  shownGroups,
  shownItemIds,
  sortGifts,
} from "./detail-model";
import type { DetailTab, Gift, RewardLine } from "./detail-model";
import { useBondGifts, useRewardItemNames } from "./use-bond";
import type { BondList } from "./use-bond";

type Ready = Extract<BondList, { status: "ready" }>;
const count = (value: number) => value.toLocaleString("zh-CN");

/** 道具单元：图标位、名称（链接到道具详情）、数量。没有名称或不是公开道具时不是链接。 */
function ItemCell({
  item,
  name,
  quantity,
}: {
  item: { id: number | null; state: "resolved" | "missing" | "excluded" };
  name: string | undefined;
  quantity?: string;
}) {
  const id = item.id;
  const label = name ?? (id === null ? "—" : `#${id}`);
  const icon =
    id !== null ? (
      <GameIcon
        target={{ kind: "item", id }}
        placeholder={<PackageOpen />}
        unconnectedText="—"
        className="bond-item-icon"
        decorative
      />
    ) : (
      <span className="bond-item-icon" aria-hidden="true" />
    );
  return (
    <span className="bond-item">
      {icon}
      {item.state === "resolved" && name ? (
        <Link className="bond-item-link" href={`/?item=${id}`} data-item-ref={id}>
          {name}
        </Link>
      ) : (
        <span className="bond-item-plain">{label}</span>
      )}
      {quantity && <b className="bond-quantity">× {quantity}</b>}
    </span>
  );
}

function RewardRows({
  lines,
  totalWeight,
  names,
}: {
  lines: RewardLine[];
  totalWeight: number;
  names: ReadonlyMap<number, string> | undefined;
}) {
  return (
    <table className="bond-table bond-rewards">
      <thead>
        <tr>
          <th scope="col">道具</th>
          <th scope="col" className="num">
            组内概率
          </th>
        </tr>
      </thead>
      <tbody>
        {lines.map((line) => (
          <tr key={line.entryIds.join(",")}>
            <td>
              <ItemCell
                item={line.item}
                name={line.item.id === null ? undefined : names?.get(line.item.id)}
                quantity={quantityText(line.minCount, line.maxCount)}
              />
            </td>
            <td className="num">{percentText(line.weight, totalWeight)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function AbilityPanel({
  supporter,
  ready,
  manifest,
  params,
  update,
}: {
  supporter: Supporter;
  ready: Ready;
  manifest: Manifest | undefined;
  params: URLSearchParams;
  update: Update;
}) {
  const level = pickLevel(params.get("lv"), supporter.levels);
  const last = supporter.levels[supporter.levels.length - 1];
  const reward = level.rewardId === null ? undefined : ready.rewardById.get(level.rewardId);
  const groups = useMemo(() => shownGroups(reward, ready.groupById), [reward, ready.groupById]);
  const effects = useMemo(() => buffEffects(reward), [reward]);
  const names = useRewardItemNames(manifest, shownItemIds(groups), true);
  const titled = groups.length > 1;
  return (
    <div className="bond-panel">
      <section className="bond-levels" aria-labelledby="bond-levels-title">
        <div className="bond-levels-head">
          <h3 id="bond-levels-title">羁绊等级</h3>
          {supporter.levels.length > 1 && (
            <ToggleButtonGroup
              aria-label="羁绊等级"
              className="bond-segment"
              selectionMode="single"
              disallowEmptySelection
              selectedKeys={[String(level.level)]}
              onSelectionChange={(keys: Set<Key>) => {
                const next = [...keys][0];
                if (next !== undefined) update({ lv: next === String(last.level) ? null : String(next) });
              }}
            >
              {supporter.levels.map((row) => (
                <ToggleButton key={row.level} id={String(row.level)} className="bond-segment-item">
                  Lv.{row.level}
                </ToggleButton>
              ))}
            </ToggleButtonGroup>
          )}
        </div>
        <dl className="bond-stats">
          <div>
            <dt>支援力</dt>
            <dd>{count(level.supportCost)}</dd>
          </div>
          <div>
            <dt>支援次数</dt>
            <dd>{count(level.supportCount)}</dd>
          </div>
          {level.nextSupportId !== null && (
            <div>
              <dt>升到 Lv.{level.level + 1} 所需羁绊值</dt>
              <dd>{count(level.upgradePoints)}</dd>
            </div>
          )}
        </dl>
      </section>
      {groups.length > 0 && (
        <section className="bond-section" aria-labelledby="bond-rewards-title">
          <h3 id="bond-rewards-title">支援奖励</h3>
          {groups.map((group, index) => (
            <div className="bond-group" key={group.groupId}>
              {titled && (
                <h4>
                  奖励组 {index + 1}
                  {group.kind === "items" && <small>{count(group.lines.length)} 项</small>}
                </h4>
              )}
              {group.kind === "items" ? (
                <RewardRows lines={group.lines} totalWeight={group.totalWeight} names={names} />
              ) : (
                <p className="bond-dash">—</p>
              )}
            </div>
          ))}
        </section>
      )}
      {effects.length > 0 && (
        <section className="bond-section" aria-labelledby="bond-effects-title">
          <h3 id="bond-effects-title">支援效果</h3>
          <table className="bond-table bond-effects">
            <thead>
              <tr>
                <th scope="col">名称</th>
                <th scope="col" className="num">
                  效果
                </th>
                <th scope="col" className="num">
                  持续时间
                </th>
              </tr>
            </thead>
            <tbody>
              {effects.map((effect) => (
                <tr key={effect.slot} data-effect-id={effect.effectId}>
                  <td data-label="名称">{effect.name ?? "—"}</td>
                  <td className="num" data-label="效果">
                    {effectParameterText(effect)}
                  </td>
                  <td className="num" data-label="持续时间">
                    {durationText(effect.durationTenthsOfSecond)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}

/** 小分页：上一页、页码（7 页以上折叠成「…」）、下一页，页多时加「跳至 N 页」。 */
function Pager({
  page,
  pages,
  go,
}: {
  page: number;
  pages: number;
  go: (page: number) => void;
}) {
  const [jump, setJump] = useState("");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const target = Number(jump);
    if (Number.isInteger(target) && target >= 1) go(Math.min(target, pages));
    setJump("");
  };
  return (
    <nav className="bond-pager" aria-label="分页">
      <Button className="bond-page-step" isDisabled={page <= 1} onPress={() => go(page - 1)}>
        <ChevronLeft aria-hidden="true" />
        上一页
      </Button>
      <span className="bond-page-compact" aria-hidden="true">
        {page} / {pages}
      </span>
      <ol className="bond-page-list">
        {pageWindow(page, pages).map((entry, index) => (
          <li key={entry === "…" ? `gap-${index}` : entry}>
            {entry === "…" ? (
              <span className="bond-page-gap">…</span>
            ) : (
              <Button
                className="bond-page-number"
                aria-label={`第 ${entry} 页`}
                aria-current={entry === page ? "page" : undefined}
                onPress={() => go(entry)}
              >
                <span>{entry}</span>
              </Button>
            )}
          </li>
        ))}
      </ol>
      <Button className="bond-page-step" isDisabled={page >= pages} onPress={() => go(page + 1)}>
        下一页
        <ChevronRight aria-hidden="true" />
      </Button>
      {pages > 7 && (
        <form className="bond-jump" onSubmit={submit}>
          <label>
            跳至
            <input
              inputMode="numeric"
              aria-label="跳至页码"
              value={jump}
              onChange={(event) => setJump(event.target.value.replace(/\D/g, ""))}
            />
            页
          </label>
        </form>
      )}
    </nav>
  );
}

function GiftTable({
  gifts,
  names,
}: {
  gifts: readonly Gift[];
  names: ReadonlyMap<number, string> | undefined;
}) {
  return (
    <table className="bond-table bond-gifts">
      <thead>
        <tr>
          <th scope="col">礼物</th>
          <th scope="col" className="num">
            基础羁绊值
          </th>
          <th scope="col" className="num">
            额外羁绊值
          </th>
          <th scope="col" className="num">
            合计
          </th>
        </tr>
      </thead>
      <tbody>
        {gifts.map((gift) => (
          <tr key={gift.id}>
            <td>
              <ItemCell item={{ id: gift.id, state: "resolved" }} name={names?.get(gift.id)} />
            </td>
            <td className="num base" data-label="基础">
              {count(gift.base)}
            </td>
            <td className="num extra" data-label="额外">
              {count(gift.extra)}
            </td>
            <td className="num total" data-label="合计">
              {count(gift.total)}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function GiftsPanel({
  supporter,
  manifest,
  params,
  update,
  printing,
}: {
  supporter: Supporter;
  manifest: Manifest | undefined;
  params: URLSearchParams;
  update: Update;
  printing: boolean;
}) {
  const all = useBondGifts(manifest, true);
  const mine = useMemo(
    () => (all.status === "ready" ? giftsOf(supporter.personType, all.value) : []),
    [all, supporter.personType],
  );
  const names = useRewardItemNames(manifest, useMemo(() => mine.map((gift) => gift.id), [mine]), true);
  const sorted = useMemo(
    () => (names ? sortGifts(mine, names) : undefined),
    [mine, names],
  );
  const q = params.get("gq") ?? "";
  const filtered = useMemo(() => (sorted ? filterGifts(sorted, q) : []), [sorted, q]);
  const size = giftSize(params.get("gsize"));
  const pages = pageCount(filtered.length, size);
  const page = clampPage(params.get("gpage"), pages);
  const visible = printing ? filtered : filtered.slice((page - 1) * size, page * size);

  // 搜索框：组字时不写网址，停手 220ms 后写；换搜索词回到第 1 页。
  const [draft, setDraft] = useState(q);
  const [composing, setComposing] = useState(false);
  const latest = useRef(update);
  latest.current = update;
  useEffect(() => setDraft(q), [q]);
  useEffect(() => {
    if (composing || draft === q) return;
    const timer = setTimeout(() => latest.current({ gq: draft || null, gpage: null }), 220);
    return () => clearTimeout(timer);
  }, [draft, composing, q]);

  if (all.status === "error")
    return (
      <Empty title="资料加载失败" error action={<Retry onClick={all.retry} />}>
        {all.error}
      </Empty>
    );
  if (all.status === "unconnected" || all.status === "absent") return <Empty title="—" />;
  if (!sorted) return <Loading />;
  return (
    <div className="bond-panel bond-gift-panel">
      <div className="bond-gift-tools">
        <SearchField
          aria-label="搜索礼物"
          className="bond-gift-search"
          value={draft}
          onChange={setDraft}
          onClear={() => update({ gq: null, gpage: null })}
        >
          <Search aria-hidden="true" />
          <Input
            placeholder="搜索礼物"
            onCompositionStart={() => setComposing(true)}
            onCompositionEnd={(event) => {
              setComposing(false);
              setDraft(event.currentTarget.value);
            }}
          />
          <Button className="bond-search-clear" aria-label="清空搜索">
            <X aria-hidden="true" />
          </Button>
        </SearchField>
        <p className="bond-count-inline" role="status">
          共 {count(filtered.length)} 件
        </p>
      </div>
      {filtered.length === 0 ? (
        <Empty title="没有匹配的礼物" />
      ) : (
        <GiftTable gifts={visible} names={names} />
      )}
      {filtered.length > 0 && (
        <div className="bond-gift-foot">
          <div className="bond-size">
            <span id="bond-size-label">每页</span>
            <ToggleButtonGroup
              aria-labelledby="bond-size-label"
              className="bond-segment"
              selectionMode="single"
              disallowEmptySelection
              selectedKeys={[String(size)]}
              onSelectionChange={(keys: Set<Key>) => {
                const next = [...keys][0];
                if (next !== undefined)
                  update({ gsize: next === String(GIFT_SIZES[0]) ? null : String(next), gpage: null });
              }}
            >
              {GIFT_SIZES.map((option) => (
                <ToggleButton key={option} id={String(option)} className="bond-segment-item">
                  {option}
                </ToggleButton>
              ))}
            </ToggleButtonGroup>
          </div>
          <Pager page={page} pages={pages} go={(next) => update({ gpage: next === 1 ? null : String(next) })} />
        </div>
      )}
    </div>
  );
}

/** 打印：只印当前人物、当前等级；喜爱礼物印全部、不分页。系统打印前后切换 `printing`。 */
function usePrinting() {
  const [printing, setPrinting] = useState(false);
  useEffect(() => {
    const before = () => flushSync(() => setPrinting(true));
    const after = () => setPrinting(false);
    addEventListener("beforeprint", before);
    addEventListener("afterprint", after);
    return () => {
      removeEventListener("beforeprint", before);
      removeEventListener("afterprint", after);
    };
  }, []);
  return printing;
}

export function BondDetail({
  supporter,
  ready,
  manifest,
  params,
  update,
  close,
}: {
  supporter: Supporter;
  ready: Ready;
  manifest: Manifest | undefined;
  params: URLSearchParams;
  update: Update;
  close: () => void;
}) {
  const printing = usePrinting();
  // 欧罗拉这样的人没有喜爱礼物：礼物读到之前先留着标签，读到为空就不显示。
  const gifts = useBondGifts(manifest, true);
  const hasGifts = gifts.status !== "ready" || giftsOf(supporter.personType, gifts.value).length > 0;
  const tab: DetailTab = pickTab(params.get("tab"), hasGifts);
  const level = pickLevel(params.get("lv"), supporter.levels);
  useEffect(() => {
    const previous = document.title;
    document.title = `${supporter.name} · 羁绊 · 彩虹岛手札`;
    return () => {
      document.title = previous;
    };
  }, [supporter.name]);
  const print = () => window.print();
  return (
    <ModalOverlay
      isOpen
      isDismissable
      onOpenChange={(open) => {
        if (!open) close();
      }}
      className="bond-overlay"
    >
      <Modal className="bond-modal">
        <Dialog className="bond-dialog" aria-label={supporter.name} data-person-type={supporter.personType}>
          <header className="bond-dialog-head">
            <div className="bond-topbar no-print">
              <Button className="bond-back" onPress={close}>
                <ChevronLeft aria-hidden="true" />
                返回
              </Button>
              <Button className="bond-icon-button" aria-label="打印" onPress={print}>
                <Printer aria-hidden="true" />
              </Button>
              <Button className="bond-icon-button bond-close" aria-label="关闭" onPress={close}>
                <X aria-hidden="true" />
              </Button>
            </div>
            <p className="bond-eyebrow">支援者 #{supporter.personType}</p>
            <Heading slot="title" level={2} className="bond-title">
              {supporter.name}
            </Heading>
            {supporter.area && <p className="bond-eyebrow">{supporter.area.name}</p>}
            {printing && supporter.levels.length > 1 && <p className="bond-eyebrow print-only">Lv.{level.level}</p>}
          </header>
          <Tabs
            className="bond-tabs"
            selectedKey={tab}
            onSelectionChange={(key) => update({ tab: key === "gifts" ? "gifts" : null, gq: null, gpage: null, gsize: null })}
          >
            <div className="bond-tabbar no-print">
              <SegmentedTabList aria-label="支援者信息">
                <SegmentedTab id="ability">支援能力</SegmentedTab>
                {hasGifts && <SegmentedTab id="gifts">喜爱礼物</SegmentedTab>}
              </SegmentedTabList>
            </div>
            <TabPanel id="ability" className="bond-body">
              <AbilityPanel
                supporter={supporter}
                ready={ready}
                manifest={manifest}
                params={params}
                update={update}
              />
            </TabPanel>
            <TabPanel id="gifts" className="bond-body">
              <GiftsPanel
                supporter={supporter}
                manifest={manifest}
                params={params}
                update={update}
                printing={printing}
              />
            </TabPanel>
          </Tabs>
        </Dialog>
      </Modal>
    </ModalOverlay>
  );
}
