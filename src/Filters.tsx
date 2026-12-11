import { ArrowRight, Check, ChevronDown, ChevronRight, Minus, Search, SlidersHorizontal, X } from "lucide-react";
import { Fragment, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { ReactNode } from "react";
import {
  Button,
  Checkbox,
  Input,
  Label,
  ListBox,
  ListBoxItem,
  Popover,
  Radio,
  RadioGroup,
  Select,
  SelectValue,
  TextField,
} from "react-aria-components";
import type { CategoryNode } from "./display-model";
import type { Item } from "./item-data";
import { levelFields } from "./display-model";
import {
  activeCategories,
  categoryState,
  categoryTrails,
  categoryTree,
  classOptions,
  filterCount,
  filterKeys,
  rangeErrors,
  stateFilters,
  toggleCategory,
  values,
} from "./catalog";
import type { Patch, Update } from "./navigation";

/** 手机宽度：分类改折叠树，条件竖排。与外壳的底栏断点一致。 */
const NARROW = "(max-width: 767px)";
export function useNarrow() {
  return useSyncExternalStore(
    (notify) => {
      const query = matchMedia(NARROW);
      query.addEventListener("change", notify);
      return () => query.removeEventListener("change", notify);
    },
    () => matchMedia(NARROW).matches,
    () => false,
  );
}

/** 搜索只查名称。输入法组字期间不应用，组字完成后再写进网址。 */
export function SearchBar({
  params,
  update,
  disabled,
}: {
  params: URLSearchParams;
  update: Update;
  disabled: boolean;
}) {
  const query = params.get("q") || "";
  const [draft, setDraft] = useState(query);
  const [composing, setComposing] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const latestUpdate = useRef(update);
  latestUpdate.current = update;
  useEffect(() => setDraft(query), [query]);
  useEffect(() => {
    if (composing || draft === query) return;
    const timer = setTimeout(
      () => latestUpdate.current({ q: draft, page: "1" }),
      220,
    );
    return () => clearTimeout(timer);
  }, [draft, composing, query]);
  // 「/」聚焦搜索框（不在输入控件里、没有修饰键时）。
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "/" || event.ctrlKey || event.metaKey || event.altKey)
        return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("input,textarea,select,[contenteditable='true']"))
        return;
      event.preventDefault();
      input.current?.focus();
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, []);
  return (
    <form
      className="items-search"
      role="search"
      onSubmit={(event) => {
        event.preventDefault();
        if (!composing) update({ q: draft, page: "1" });
      }}
    >
      <Search aria-hidden="true" className="items-search-icon" />
      <input
        ref={input}
        id="item-search"
        aria-label="搜索道具名称"
        placeholder="搜索道具名称"
        autoComplete="off"
        disabled={disabled}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onCompositionStart={() => setComposing(true)}
        onCompositionEnd={(event) => {
          setComposing(false);
          setDraft(event.currentTarget.value);
        }}
      />
      {draft ? (
        <button
          className="items-search-clear"
          type="button"
          aria-label="清空搜索"
          onClick={() => {
            setDraft("");
            update({ q: null, page: "1" });
            input.current?.focus();
          }}
        >
          <X />
        </button>
      ) : (
        <kbd className="items-search-key" aria-hidden="true">
          /
        </kbd>
      )}
      <button
        className="items-search-submit"
        type="submit"
        aria-label="搜索"
        disabled={disabled}
      >
        <ArrowRight aria-hidden="true" />
      </button>
    </form>
  );
}

/** 「分类与条件（N）」：N 是已设的条件数，分类选择合起来算一项。 */
export function FilterToggle({
  items,
  params,
  open,
  disabled,
  onToggle,
}: {
  items: Item[];
  params: URLSearchParams;
  open: boolean;
  disabled: boolean;
  onToggle: () => void;
}) {
  const count = filterCount(items, params);
  return (
    <Button
      id="item-filter-toggle"
      className="filter-toggle"
      aria-expanded={open}
      aria-controls="item-filter-panel"
      isDisabled={disabled}
      onPress={onToggle}
    >
      <SlidersHorizontal aria-hidden="true" />
      {count ? `分类与条件（${count}）` : "分类与条件"}
      <ChevronDown aria-hidden="true" className="filter-toggle-arrow" />
    </Button>
  );
}

/** 勾选项：背包可半选；外观手写，交互走 React Aria Checkbox。 */
function Tick({
  state,
  onChange,
  children,
}: {
  state: "on" | "partial" | "off";
  onChange: (checked: boolean) => void;
  children: ReactNode;
}) {
  return (
    <Checkbox
      className="tick"
      isSelected={state === "on"}
      isIndeterminate={state === "partial"}
      onChange={onChange}
    >
      <span className="tick-box" aria-hidden="true">
        {state === "partial" ? <Minus /> : state === "on" ? <Check /> : null}
      </span>
      <span className="tick-text">{children}</span>
    </Checkbox>
  );
}

type CategoryProps = {
  tree: CategoryNode[];
  selected: string[];
  open: string[];
  select: (key: string) => void;
  setOpen: (keys: string[]) => void;
};

/** 桌面：三列级联，背包 › 道具类型 › 第二层；点箭头看下一层，勾选框选分类。 */
function CategoryCascade({ tree, selected, open, select, setOpen }: CategoryProps) {
  const bag = tree.find((node) => node.key === open[0]) ?? tree[0];
  const type = bag?.children.find((node) => node.key === open[1]);
  const column = (
    label: string,
    nodes: CategoryNode[],
    active: string | undefined,
    onOpen: (node: CategoryNode) => void,
  ) => (
    <div className="cascade-col" role="group" aria-label={label}>
      <h3>{label}</h3>
      <ul>
        {nodes.map((node) => (
          <li
            key={node.key}
            className="cascade-row"
            data-open={node.key === active || undefined}
          >
            <Tick
              state={categoryState(selected, node.key)}
              onChange={() => select(node.key)}
            >
              {node.label}
            </Tick>
            {node.children.length > 0 && (
              <Button
                className="cascade-open"
                aria-label={`展开${node.label}`}
                aria-expanded={node.key === active}
                onPress={() => onOpen(node)}
              >
                <ChevronRight aria-hidden="true" />
              </Button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
  return (
    <div className="cascade">
      {column("背包", tree, bag?.key, (node) => setOpen([node.key]))}
      {column("道具类型", bag?.children ?? [], type?.key, (node) =>
        setOpen([bag!.key, node.key]),
      )}
      <div className="cascade-col cascade-second" role="group" aria-label="第二层">
        <h3>第二层</h3>
        <ul>
          {(type?.children ?? []).map((node) => (
            <li key={node.key}>
              <Tick
                state={categoryState(selected, node.key)}
                onChange={() => select(node.key)}
              >
                {node.label}
              </Tick>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/** 手机：折叠树，背包 → 类型 → 第二层（三列，限高可滚动）。 */
function CategoryTree({ tree, selected, open, select, setOpen }: CategoryProps) {
  const toggle = (key: string) =>
    setOpen(open.includes(key) ? open.filter((value) => value !== key) : [...open, key]);
  const row = (node: CategoryNode, depth: number) => (
    <div className="tree-row" data-depth={depth}>
      <Tick
        state={categoryState(selected, node.key)}
        onChange={() => select(node.key)}
      >
        {node.label}
      </Tick>
      {node.children.length > 0 && (
        <Button
          className="cascade-open"
          aria-label={`${open.includes(node.key) ? "收起" : "展开"}${node.label}`}
          aria-expanded={open.includes(node.key)}
          onPress={() => toggle(node.key)}
        >
          <ChevronDown aria-hidden="true" />
        </Button>
      )}
    </div>
  );
  return (
    <ul className="category-tree">
      {tree.map((bag) => (
        <li key={bag.key}>
          {row(bag, 0)}
          {open.includes(bag.key) && (
            <ul>
              {bag.children.map((type) => (
                <li key={type.key}>
                  {row(type, 1)}
                  {open.includes(type.key) && type.children.length > 0 && (
                    <ul className="tree-second">
                      {type.children.map((node) => (
                        <li key={node.key}>
                          <Tick
                            state={categoryState(selected, node.key)}
                            onChange={() => select(node.key)}
                          >
                            {node.label}
                          </Tick>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
          )}
        </li>
      ))}
    </ul>
  );
}

/** 下拉展开后把已选项滚到列表中间（列表限高约 6 项，已选项可能在可视范围外）。 */
function scrollSelectedIntoView() {
  requestAnimationFrame(() => {
    const item = document.querySelector<HTMLElement>(".select-list [data-selected]");
    const list = item?.closest<HTMLElement>(".select-list");
    if (item && list)
      list.scrollTop = item.offsetTop - (list.clientHeight - item.offsetHeight) / 2;
  });
}

/** 桌面默认展开的两层：装备栏 › 战斗物品；没有这两项时退回第一个背包的第一个类型。 */
function defaultOpen(tree: CategoryNode[]): string[] {
  const bag = tree.find((node) => node.key === "equipment") ?? tree[0];
  const type =
    bag?.children.find((node) => node.label === "战斗物品") ?? bag?.children[0];
  return bag ? (type ? [bag.key, type.key] : [bag.key]) : [];
}

const STATE_OPTIONS = [
  ["any", "不限"],
  ["1", "可以"],
  ["0", "不可以"],
] as const;

export function FilterPanel({
  items,
  params,
  update,
}: {
  items: Item[];
  params: URLSearchParams;
  update: Update;
}) {
  const narrow = useNarrow();
  const tree = useMemo(() => categoryTree(items), [items]);
  const trails = useMemo(() => categoryTrails(tree), [tree]);
  const classes = useMemo(() => classOptions(items), [items]);
  const selected = activeCategories(items, params);
  // 桌面默认展开「装备栏 › 战斗物品」；手机的折叠树默认全部收起。网址里有 tree 就照网址。
  const open = params.has("tree")
    ? values(params, "tree")
    : narrow
      ? []
      : defaultOpen(tree);
  const job = classes.some((option) => option.key === params.get("job"))
    ? params.get("job")!
    : "";
  const errors = rangeErrors(params);
  const filter = (patch: Patch) => update({ ...patch, page: "1" });
  const category: CategoryProps = {
    tree,
    selected,
    open,
    select: (key) =>
      filter({ cats: toggleCategory(tree, selected, key).join(",") }),
    setOpen: (keys) => update({ tree: keys.join(",") }),
  };
  return (
    <section
      id="item-filter-panel"
      className="filter-panel"
      aria-label="分类与条件"
    >
      <div className="fp-block fp-category">
        <div className="fp-heading">
          <h2>分类</h2>
          {selected.length > 0 && (
            <ul className="chip-list" aria-label="已选分类">
              {selected.map((key) => {
                const trail = trails.get(key) ?? [key];
                // 标签只写末级名：「雨伞」，不写上面几层。
                const text = trail[trail.length - 1];
                return (
                  <li key={key}>
                    <Button
                      className="chip"
                      aria-label={`移除分类 ${text}`}
                      onPress={() =>
                        filter({ cats: selected.filter((value) => value !== key).join(",") })
                      }
                    >
                      {text}
                      <X aria-hidden="true" />
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        {narrow ? <CategoryTree {...category} /> : <CategoryCascade {...category} />}
      </div>

      <div className="fp-block fp-levels">
        {levelFields.map(([key, , label]) => (
          <div className="range-field" key={key}>
            <span className="fp-label" id={`range-${key}`}>
              {label}
            </span>
            <div className="range-inputs" role="group" aria-labelledby={`range-${key}`}>
              {(["min", "max"] as const).map((end) => (
                <Fragment key={end}>
                  {end === "max" && (
                    <span className="range-dash" aria-hidden="true">
                      –
                    </span>
                  )}
                  <TextField
                    className="range-input"
                    aria-label={`${label}${end === "min" ? "最低" : "最高"}`}
                    inputMode={key === "lii" ? "decimal" : "numeric"}
                    isInvalid={!!errors[key]}
                    value={params.get(`${key}${end}`) || ""}
                    onChange={(value) => filter({ [`${key}${end}`]: value })}
                  >
                    <Input placeholder={end === "min" ? "最低" : "最高"} />
                  </TextField>
                </Fragment>
              ))}
            </div>
            {errors[key] && (
              <p className="validation" role="alert">
                {errors[key]}
              </p>
            )}
          </div>
        ))}
      </div>

      <div className="fp-block fp-states">
        <Select
          className="job-select"
          selectedKey={job || "any"}
          onOpenChange={(isOpen) => isOpen && scrollSelectedIntoView()}
          onSelectionChange={(key) =>
            filter({ job: key === "any" ? null : String(key) })
          }
        >
          <Label className="fp-label">职业</Label>
          <Button className="select-trigger">
            <SelectValue />
            <ChevronDown aria-hidden="true" className="select-arrow" />
          </Button>
          <Popover className="select-popover" placement="bottom start" shouldFlip={false}>
            <ListBox className="select-list">
              <ListBoxItem id="any" className="select-item" textValue="不限职业">
                {({ isSelected }) => (
                  <>
                    不限职业
                    {isSelected && <Check aria-hidden="true" className="select-check" />}
                  </>
                )}
              </ListBoxItem>
              {classes.map((option) => (
                <ListBoxItem
                  key={option.key}
                  id={option.key}
                  className="select-item"
                  textValue={option.label}
                >
                  {({ isSelected }) => (
                    <>
                      {option.label}
                      {isSelected && <Check aria-hidden="true" className="select-check" />}
                    </>
                  )}
                </ListBoxItem>
              ))}
            </ListBox>
          </Popover>
        </Select>
        {stateFilters.map(([key, label]) => {
          const value = ["0", "1"].includes(params.get(key) || "")
            ? params.get(key)!
            : "any";
          return (
            <RadioGroup
              key={key}
              className="segment-field"
              orientation="horizontal"
              value={value}
              onChange={(next) => filter({ [key]: next === "any" ? null : next })}
            >
              <Label className="fp-label">{label}</Label>
              <div className="segment">
                {STATE_OPTIONS.map(([option, text]) => (
                  <Radio key={option} value={option} className="segment-item">
                    {text}
                  </Radio>
                ))}
              </div>
            </RadioGroup>
          );
        })}
      </div>

      <div className="fp-footer">
        <Tick
          state={params.get("initial") === "1" ? "on" : "off"}
          onChange={(checked) => filter({ initial: checked ? "1" : null })}
        >
          只查初始形态
        </Tick>
        <Tick
          state={params.get("exact") === "1" ? "on" : "off"}
          onChange={(checked) => filter({ exact: checked ? "1" : null })}
        >
          精准匹配
        </Tick>
        <Button
          className="filter-reset"
          onPress={() => {
            if (filterCount(items, params) === 0) return;
            filter(Object.fromEntries(filterKeys.map((key) => [key, null])));
          }}
        >
          重置筛选
        </Button>
      </div>
    </section>
  );
}
