import { useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import {
  Button,
  ListBox,
  ListBoxItem,
  Popover,
  Select,
  SelectValue,
  ToggleButton,
  ToggleButtonGroup,
} from "react-aria-components";
import { ChevronDown, ImageOff, Search, X } from "lucide-react";
import { Empty, Loading, Pager, Retry } from "./components";
import { pageState } from "./catalog";
import { AcquireTab } from "./fashion/FashionAcquire";
import { FashionCard, FashionGrid } from "./fashion/FashionCard";
import { FashionDialog, orDash } from "./fashion/FashionDialog";
import type { DialogTab } from "./fashion/FashionDialog";
import { FashionNav } from "./fashion/FashionNav";
import {
  CATEGORIES,
  cardCaption,
  fashionQuery,
  filterEntries,
  levelLabel,
  levelOptions,
  orderedGroups,
  shareText,
  subLabel,
} from "./fashion/categories";
import type { Entry, FashionKind, WeaponGroup } from "./fashion/categories";
import { useFashion } from "./fashion/use-fashion";
import { useRenewalByItem } from "./fashion/use-renewal";
import { GameIcon } from "./icons/GameIcon";
import type { Item } from "./item-data";
import type { Manifest } from "../contracts/items-v1/types.d.ts";
import type { Patch, Update } from "./navigation";

const count = (value: number) => value.toLocaleString("zh-CN");

function EntryIcon({ entry, decorative = true }: { entry: Entry; decorative?: boolean }) {
  return (
    <GameIcon
      target={{ kind: "frame", resourceId: entry.icon.resourceId, index: entry.icon.index }}
      placeholder={<ImageOff />}
      unconnectedText="—"
      className="beauty-icon"
      decorative={decorative}
    />
  );
}

/**
 * 展示：照游戏悬停框——名称、说明原文、「永久激活时尚值」「焕新值」。
 * 名片没有名称和说明，只放数值行；焕新值按券计，在获取方式里。闪耀名片加一行重复保存时尚值。
 */
function ShowTab({ entry }: { entry: Entry }) {
  const card = entry.kind === "card";
  return (
    <dl className="fashion-show">
      {!card && (
        <div className="fashion-show-name">
          <dt className="visually-hidden">名称</dt>
          <dd>{entry.name ?? "—"}</dd>
        </div>
      )}
      {entry.description && (
        <div className="fashion-show-desc">
          <dt className="visually-hidden">说明</dt>
          <dd>{entry.description}</dd>
        </div>
      )}
      <div>
        <dt>永久激活时尚值</dt>
        <dd>{orDash(entry.fashionScore)}</dd>
      </div>
      {!card && (
        <div>
          <dt>焕新值</dt>
          <dd>{orDash(entry.renewal)}</dd>
        </div>
      )}
      {card && levelLabel("card", entry.level) === "闪耀" && (
        <div>
          <dt>重复保存时尚值</dt>
          <dd>—</dd>
        </div>
      )}
    </dl>
  );
}

function EntryDialog({
  entry,
  groups,
  manifest,
  nameOf,
  tab,
  onTab,
  onClose,
}: {
  entry: Entry;
  groups: ReadonlyMap<number, WeaponGroup>;
  manifest: Manifest | undefined;
  nameOf: (id: number) => string | null;
  tab: string;
  onTab: (id: string) => void;
  onClose: () => void;
}) {
  const def = CATEGORIES[entry.kind];
  const renewal = useRenewalByItem(manifest);
  const level = levelLabel(entry.kind, entry.level);
  const share = shareText(entry);
  const group = entry.groupId === null ? undefined : groups.get(entry.groupId);
  const tags =
    entry.kind === "card"
      ? [share && level ? `${level} · ${share}` : (level ?? "—")]
      : entry.kind === "weaponSkin"
        ? [group?.name ?? "—", level ?? "—"]
        : level
          ? [level]
          : [];
  const tabs: DialogTab[] = [
    { id: "show", label: "展示", content: <ShowTab entry={entry} /> },
    ...(entry.acquire.length
      ? [
          {
            id: "obtain",
            label: "获取方式",
            content: <AcquireTab entry={entry} manifest={manifest} nameOf={nameOf} renewal={renewal} />,
          },
        ]
      : []),
  ];
  return (
    <FashionDialog
      onClose={onClose}
      icon={<EntryIcon entry={entry} decorative={false} />}
      kicker={`${def.label} #${entry.id}`}
      title={def.named ? (entry.name ?? "—") : (subLabel(entry.kind, entry.sub) ?? def.label)}
      tags={tags}
      tabs={tabs}
      tab={tab}
      onTab={onTab}
    />
  );
}

function Chips({
  label,
  mode,
  selected,
  onChange,
  options,
}: {
  label: string;
  mode: "single" | "multiple";
  selected: string[];
  onChange: (keys: string[]) => void;
  options: { key: string; label: string }[];
}) {
  return (
    <ToggleButtonGroup
      className="fashion-chips"
      aria-label={label}
      selectionMode={mode}
      disallowEmptySelection={mode === "single"}
      selectedKeys={selected}
      onSelectionChange={(keys) => onChange([...keys].map(String))}
    >
      {options.map((option) => (
        <ToggleButton key={option.key} id={option.key} className="fashion-chip">
          {option.label}
        </ToggleButton>
      ))}
    </ToggleButtonGroup>
  );
}

/** 武器类型：下拉单选，「全部」加游戏里的 41 组（按游戏下拉顺序）。 */
function GroupSelect({
  groups,
  value,
  onChange,
}: {
  groups: WeaponGroup[];
  value: string;
  onChange: (id: string) => void;
}) {
  return (
    <Select
      className="fashion-select"
      aria-label="武器类型"
      selectedKey={value || "all"}
      onSelectionChange={(key) => onChange(key === "all" ? "" : String(key))}
    >
      <Button className="fashion-select-button">
        <SelectValue />
        <ChevronDown aria-hidden="true" />
      </Button>
      <Popover className="fashion-popover">
        <ListBox className="fashion-listbox">
          <ListBoxItem id="all" className="fashion-option">
            全部
          </ListBoxItem>
          {orderedGroups(groups).map((group) => (
            <ListBoxItem key={group.id} id={String(group.id)} className="fashion-option">
              {group.name ?? `类型 ${group.id}`}
            </ListBoxItem>
          ))}
        </ListBox>
      </Popover>
    </Select>
  );
}

export function FashionPage({
  kind,
  items,
  manifest,
  params,
  update,
  statusText,
  itemsUnavailable,
}: {
  kind: FashionKind;
  items: Item[];
  /** Items release the rules package is paired with; undefined until the items are read. */
  manifest: Manifest | undefined;
  params: URLSearchParams;
  update: Update;
  statusText: string;
  /** What to show while the items release is loading, failed or not connected. */
  itemsUnavailable: ReactNode;
}) {
  const def = CATEGORIES[kind];
  const rules = useFashion(kind, manifest);
  const entries = rules.status === "ready" ? rules.value.entries : undefined;
  const groups = useMemo(
    () => new Map((rules.status === "ready" ? rules.value.groups : []).map((group) => [group.id, group])),
    [rules],
  );
  const byId = useMemo(
    () => new Map((entries ?? []).map((entry) => [entry.id, entry])),
    [entries],
  );
  const byItem = useMemo(() => new Map(items.map((item) => [item.id, item.name])), [items]);
  const nameOf = (id: number) => byItem.get(String(id)) ?? null;
  const requested = params.get("entry");
  const selected =
    requested && /^[1-9]\d*$/.test(requested) ? byId.get(Number(requested)) : undefined;
  const query = fashionQuery(kind, params);
  // A shared link to one entry opens on that entry's own sub-category.
  const sub = selected ? selected.sub : query.sub;
  const active = { ...query, sub };
  const filtered = useMemo(
    () => (entries ? filterEntries(kind, entries, active) : []),
    [kind, entries, active.sub, active.q, active.levels.join(","), active.group],
  );
  const levels = useMemo(() => (entries ? levelOptions(kind, entries, sub) : []), [kind, entries, sub]);
  const page = pageState(params, filtered.length, "f");

  // Search box: same debounce and IME handling as the item search.
  const [draft, setDraft] = useState(query.q);
  const [composing, setComposing] = useState(false);
  const latestUpdate = useRef(update);
  latestUpdate.current = update;
  useEffect(() => setDraft(query.q), [query.q]);
  useEffect(() => {
    if (composing || draft === query.q) return;
    const timer = setTimeout(() => latestUpdate.current({ q: draft, fpage: "1" }), 220);
    return () => clearTimeout(timer);
  }, [draft, composing, query.q]);
  useEffect(() => {
    const previous = document.title;
    document.title = `${def.label} · 彩虹岛手札`;
    return () => {
      document.title = previous;
    };
  }, [def.label]);

  const filter = (patch: Patch) => update({ ...patch, fpage: "1" });
  const firstSub = def.subs?.[0]?.key;
  const chooseSub = (key: number) =>
    update({
      sub: key === firstSub ? null : String(key),
      lv: null,
      entry: null,
      dtab: null,
      fpage: "1",
    });
  const select = (id: number) => update({ entry: String(id), dtab: null }, true);
  const leave = () => {
    if (history.state?.journal?.depth) history.back();
    else update({ entry: null, dtab: null });
  };

  const status = !manifest
    ? statusText
    : rules.status === "ready"
      ? `已接入 ${count(entries!.length)} 款 · ${manifest.gameVersion}`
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
  const dialogTab = params.get("dtab") ?? "show";
  const anyFilter = def.search || def.subs || def.levels.length || def.group;
  return (
    <main
      id="main-content"
      data-data-version={manifest?.dataVersion}
      data-fashion-kind={kind}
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
      <section className="search-area fashion-top" aria-label={`${def.label}搜索与筛选`}>
        <div className="page-heading">
          <h1>{def.label}</h1>
        </div>
        <FashionNav current={kind} />
        {anyFilter && (
          <fieldset className="fashion-filters" disabled={!entries} aria-describedby="data-status">
            {def.search && (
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
                  id="fashion-search"
                  aria-label="搜索名称"
                  placeholder={def.search}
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
                      document.getElementById("fashion-search")?.focus();
                    }}
                  >
                    <X />
                  </button>
                )}
              </form>
            )}
            <div className="fashion-controls">
              {def.subs && (
                <Chips
                  label="子类"
                  mode="single"
                  selected={[String(sub)]}
                  options={def.subs.map((entry) => ({ key: String(entry.key), label: entry.label }))}
                  onChange={([next]) => {
                    if (next !== undefined && Number(next) !== sub) chooseSub(Number(next));
                  }}
                />
              )}
              {def.levels.length > 0 && (
                <div className="fashion-field">
                  <span className="fashion-field-label" aria-hidden="true">
                    品质
                  </span>
                  <Chips
                    label="品质"
                    mode="multiple"
                    selected={active.levels}
                    options={levels.map((level) => ({ key: String(level.key), label: level.label }))}
                    onChange={(keys) =>
                      filter({
                        lv: keys.sort((a, b) => Number(a) - Number(b)).join(",") || null,
                      })
                    }
                  />
                </div>
              )}
              {def.group && (
                <div className="fashion-field">
                  <span className="fashion-field-label" aria-hidden="true">
                    武器类型
                  </span>
                  <GroupSelect
                    groups={[...groups.values()]}
                    value={active.group}
                    onChange={(id) => filter({ wt: id || null })}
                  />
                </div>
              )}
            </div>
          </fieldset>
        )}
      </section>
      <section className="results-panel fashion-results" id="fashion-results" aria-label={def.label}>
        <div className="results-heading">
          <h2>
            共 <span>{entries ? count(filtered.length) : "—"}</span> 款
          </h2>
        </div>
        {!entries ? (
          unavailable
        ) : (
          <>
            <FashionGrid>
              {filtered.slice(page.start, page.start + page.size).map((entry) => (
                <FashionCard
                  key={entry.id}
                  id={`fashion-link-${entry.id}`}
                  data={{ "entry-id": entry.id }}
                  icon={<EntryIcon entry={entry} />}
                  name={def.named ? (entry.name ?? "—") : undefined}
                  caption={cardCaption(entry, groups)}
                  selected={selected?.id === entry.id}
                  onPress={() => select(entry.id)}
                />
              ))}
            </FashionGrid>
            {!filtered.length && <Empty title="没有匹配的款" />}
            <Pager total={filtered.length} params={params} update={update} prefix="f" label="款" />
          </>
        )}
      </section>
      {requested && entries && (
        <>
          {selected ? (
            <EntryDialog
              key={selected.id}
              entry={selected}
              groups={groups}
              manifest={manifest}
              nameOf={nameOf}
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
              tabs={[{ id: "show", label: "展示", content: <Empty title="此资料版本未收录该款" /> }]}
              tab="show"
              onTab={() => {}}
            />
          )}
        </>
      )}
    </main>
  );
}
