import {
  ChevronDown,
  ChevronRight,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import type { CategoryNode } from "./display-model";
import type { Item } from "./item-data";
import { levelFields } from "./display-model";
import {
  activeCategories,
  categoryState,
  categoryTree,
  classOptions,
  rangeError,
  stateFilters,
  toggleCategory,
  values,
} from "./catalog";
import { CheckLabel } from "./components";
import type { Patch, Update } from "./navigation";

/** Tri-state tree checkbox: a ticked bag shows every type below it as ticked. */
function TreeCheck({
  state,
  onChange,
  children,
}: {
  state: "on" | "partial" | "off";
  onChange: () => void;
  children: ReactNode;
}) {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (input.current) input.current.indeterminate = state === "partial";
  }, [state]);
  return (
    <label className="check-label">
      <input
        ref={input}
        type="checkbox"
        checked={state === "on"}
        onChange={onChange}
      />
      <span>{children}</span>
    </label>
  );
}

function Tree({
  nodes,
  selected,
  expanded,
  select,
  expand,
}: {
  nodes: CategoryNode[];
  selected: string[];
  expanded: string[];
  select: (key: string) => void;
  expand: (key: string) => void;
}) {
  return (
    <ul className="category-tree">
      {nodes.map((node) => (
        <li key={node.key}>
          <div className="category-node">
            {node.children.length ? (
              <button
                className="icon-button tree-toggle"
                aria-label={`${expanded.includes(node.key) ? "收起" : "展开"}${node.label}`}
                aria-expanded={expanded.includes(node.key)}
                onClick={() => expand(node.key)}
              >
                {expanded.includes(node.key) ? (
                  <ChevronDown />
                ) : (
                  <ChevronRight />
                )}
              </button>
            ) : (
              <span className="tree-spacer" />
            )}
            <TreeCheck
              state={categoryState(selected, node.key)}
              onChange={() => select(node.key)}
            >
              {node.label}
            </TreeCheck>
          </div>
          {node.children.length > 0 && expanded.includes(node.key) && (
            <Tree
              nodes={node.children}
              selected={selected}
              expanded={expanded}
              select={select}
              expand={expand}
            />
          )}
        </li>
      ))}
    </ul>
  );
}

export function Filters({
  items,
  params,
  update,
}: {
  items: Item[];
  params: URLSearchParams;
  update: Update;
}) {
  const query = params.get("q") || "";
  const [draft, setDraft] = useState(query);
  const [composing, setComposing] = useState(false);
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
  const selected = activeCategories(items, params),
    expanded = values(params, "tree");
  const filter = (patch: Patch) => update({ ...patch, page: "1" });
  const toggle = (key: string, group: string[]) =>
    group.includes(key)
      ? group.filter((value) => value !== key)
      : [...group, key];
  const tree = useMemo(() => categoryTree(items), [items]);
  const classes = useMemo(() => classOptions(items), [items]);
  const job = params.get("job") || "";
  const issue = rangeError(params);
  const conditionCount =
    (classes.some((option) => option.key === job) ? 1 : 0) +
    levelFields.filter(
      ([key]) => params.get(`${key}min`) || params.get(`${key}max`),
    ).length +
    stateFilters.filter(([key]) => ["0", "1"].includes(params.get(key) || ""))
      .length;
  return (
    <section className="search-area" aria-label="搜索与筛选">
      <div className="page-heading">
        <h1>道具图鉴</h1>
        <p>搜索名称、编号与原说明，浏览已辨识分类。</p>
      </div>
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
          id="item-search"
          aria-label="搜索道具名称或精确编号"
          placeholder="搜索名称 / 精确道具编号"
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
              document.getElementById("item-search")?.focus();
            }}
          >
            <X />
          </button>
        )}
      </form>
      <div className="search-scopes">
        <span className="muted">同时搜索</span>
        {[
          ["desc", "道具说明"],
          ["buff", "Buff名称与说明"],
          ["setname", "套装名称"],
        ].map(([key, label]) => (
          <CheckLabel
            key={key}
            disabled={key !== "desc"}
            checked={key === "desc" && params.get(key) === "1"}
            onChange={(checked) => filter({ [key]: checked ? "1" : null })}
          >
            {label}
            {key !== "desc" && "（未接入）"}
          </CheckLabel>
        ))}
      </div>
      <div className="initial-filter">
        <CheckLabel
          checked={params.get("initial") === "1"}
          onChange={(checked) => filter({ initial: checked ? "1" : null })}
        >
          只查初始形态
        </CheckLabel>
        <span className="muted">
          只作用于装备栏，其他背包照常搜索；初始形态未知的装备不出现。
        </span>
      </div>
      <details
        className="filter-box"
        open={params.get("filters") === "1"}
        onToggle={(event) => {
          const value = event.currentTarget.open ? "1" : null;
          if (value !== params.get("filters")) update({ filters: value });
        }}
      >
        <summary>
          <SlidersHorizontal />
          分类与条件
          {selected.length > 0 && <small>已选 {selected.length} 类</small>}
          {conditionCount > 0 && <small>{conditionCount} 项条件</small>}
          <ChevronDown className="summary-arrow" />
        </summary>
        <div className="filter-columns">
          <section>
            <div className="section-heading">
              <h2>道具分类</h2>
              <button
                className="text-button"
                disabled={!selected.length}
                onClick={() => filter({ cats: null })}
              >
                清空分类
              </button>
            </div>
            <Tree
              nodes={tree}
              selected={selected}
              expanded={expanded}
              select={(key) =>
                filter({
                  cats: toggleCategory(tree, selected, key).join(","),
                })
              }
              expand={(key) =>
                update({ tree: toggle(key, expanded).join(",") })
              }
            />
            <p className="muted category-help">
              勾背包即勾其下全部道具类型；不进搜索的类型不在树中。清空分类可查看分类缺失的道具。
            </p>
          </section>
          <fieldset className="conditions">
            <label className="select-label">
              职业条件
              <select
                aria-label="职业条件"
                value={classes.some((option) => option.key === job) ? job : ""}
                onChange={(event) => filter({ job: event.target.value })}
              >
                <option value="">不限</option>
                {classes.map((option) => (
                  <option key={option.key} value={option.key}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            {levelFields.map(([key, , label]) => (
              <fieldset className="level-range" key={key}>
                <legend>{label}</legend>
                <input
                  inputMode={key === "lii" ? "decimal" : "numeric"}
                  aria-label={`${label}最低`}
                  placeholder="不限"
                  value={params.get(`${key}min`) || ""}
                  onChange={(event) =>
                    filter({ [`${key}min`]: event.target.value })
                  }
                />
                <span>至</span>
                <input
                  inputMode={key === "lii" ? "decimal" : "numeric"}
                  aria-label={`${label}最高`}
                  placeholder="不限"
                  value={params.get(`${key}max`) || ""}
                  onChange={(event) =>
                    filter({ [`${key}max`]: event.target.value })
                  }
                />
              </fieldset>
            ))}
            {issue && (
              <p className="validation" role="alert">
                {issue}
              </p>
            )}
            <div>
              <CheckLabel
                checked={params.get("exact") === "1"}
                onChange={(checked) => filter({ exact: checked ? "1" : null })}
              >
                精准匹配
              </CheckLabel>
              <p className="muted">
                勾选后，职业和等级只留明确带该要求且符合的道具，不含全部职业可用或没有该项要求的道具。要求未知的道具只在“不限”时出现。
              </p>
            </div>
            <div className="flag-filters">
              {stateFilters.map(([key, label]) => (
                <label className="select-label" key={key}>
                  {label}
                  <select
                    aria-label={`${label}筛选`}
                    value={
                      ["0", "1"].includes(params.get(key) || "")
                        ? params.get(key)!
                        : ""
                    }
                    onChange={(event) => filter({ [key]: event.target.value })}
                  >
                    <option value="">不限</option>
                    <option value="1">可以</option>
                    <option value="0">不可以</option>
                  </select>
                </label>
              ))}
            </div>
          </fieldset>
        </div>
      </details>
    </section>
  );
}
