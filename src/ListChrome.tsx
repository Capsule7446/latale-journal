import { ArrowRight, Search, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Button } from "react-aria-components";
import { useNarrow } from "./Filters";
import { PAGE_SIZES, pageState } from "./catalog";
import { useShell } from "./shell/shell-context";

/**
 * 列表页的共用外观（设计验收 C1／C3／D9／D10）：灰底页头（56px 标题、状态行、搜索、筛选），
 * 内容区 x=120、宽 1200，下面是计数行和列表。任务、装扮七页和道具图鉴同一套类名（`items-*`）。
 */

/** 每页条数同道具图鉴：默认 24，可选 24／48／96；手机固定 24。旧链接里的 10／20／40 一律按 24 处理。 */
export const LIST_SIZES = PAGE_SIZES;

/** 手机固定每页 24 条：网址里的条数参数在手机上不读，列表和分页条都用返回的这份参数。 */
export function useListParams(params: URLSearchParams, prefix: string) {
  const narrow = useNarrow();
  if (!narrow || !params.has(`${prefix}size`)) return params;
  const next = new URLSearchParams(params);
  next.delete(`${prefix}size`);
  return next;
}

export function useListPage(params: URLSearchParams, total: number, prefix: string) {
  const listParams = useListParams(params, prefix);
  return { listParams, page: pageState(listParams, total, prefix, LIST_SIZES) };
}

/** 状态行：圆点＋状态文字＋可点的版本号（打开资料版本）。没有值写「—」。 */
export function ListStatus({
  text,
  version,
  action,
  alert,
}: {
  text: ReactNode;
  version?: string;
  action?: ReactNode;
  alert?: ReactNode;
}) {
  const { openSettings } = useShell();
  return (
    <div className="items-status">
      <p id="data-status" role="status">
        <span className="status-dot" aria-hidden="true" />
        {text}
        {version && (
          <>
            {" "}
            ·{" "}
            <Button className="version-link" onPress={() => openSettings("data-version")}>
              {version}
            </Button>
          </>
        )}
      </p>
      {alert && <p role="alert">{alert}</p>}
      {action}
    </div>
  );
}

export function ListHead({
  title,
  label,
  status,
  children,
}: {
  title: string;
  label: string;
  status: ReactNode;
  children?: ReactNode;
}) {
  return (
    <section className="items-head" aria-label={label}>
      <h1>{title}</h1>
      {status}
      {children}
    </section>
  );
}

/** 筛选行里「标签＋一组芯片」：标签是灰色小字（子类、品质、章、种类…）。 */
export function ListField({
  label,
  className = "",
  children,
}: {
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={`list-field ${className}`.trim()}>
      <span className="list-field-label" aria-hidden="true">
        {label}
      </span>
      {children}
    </div>
  );
}

/**
 * 胶囊搜索框：带阴影，右边「/」提示和蓝色圆形「→」提交钮。输入法组字期间不应用；
 * 停手 220ms 或回车后调用 `onCommit`，清空时传空串。「/」聚焦（不在输入控件里、没有修饰键时）。
 */
export function ListSearch({
  id,
  label,
  placeholder,
  value,
  disabled,
  onCommit,
}: {
  id: string;
  label: string;
  placeholder: string;
  value: string;
  disabled?: boolean;
  onCommit: (next: string) => void;
}) {
  const [draft, setDraft] = useState(value);
  const [composing, setComposing] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const latest = useRef(onCommit);
  latest.current = onCommit;
  useEffect(() => setDraft(value), [value]);
  useEffect(() => {
    if (composing || draft === value) return;
    const timer = setTimeout(() => latest.current(draft), 220);
    return () => clearTimeout(timer);
  }, [draft, composing, value]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "/" || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("input,textarea,select,[contenteditable='true']")) return;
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
        if (!composing) latest.current(draft);
      }}
    >
      <Search aria-hidden="true" className="items-search-icon" />
      <input
        ref={input}
        id={id}
        aria-label={label}
        placeholder={placeholder}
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
            latest.current("");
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
      <button className="items-search-submit" type="submit" aria-label="搜索" disabled={disabled}>
        <ArrowRight aria-hidden="true" />
      </button>
    </form>
  );
}
