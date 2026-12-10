import { useEffect, useState } from "react";
import type { RefObject } from "react";
import { Monitor, Moon, Sun, X } from "lucide-react";

type Theme = "system" | "light" | "dark";
type Density = "standard" | "compact";
function preference<T extends string>(
  key: string,
  allowed: T[],
  fallback: T,
): T {
  try {
    const value = localStorage.getItem(key);
    return allowed.includes(value as T) ? (value as T) : fallback;
  } catch {
    return fallback;
  }
}

/**
 * 设置对话框（外观、显示密度）。顶栏的「设置」按钮和首页的版本号都通过 `ShellContext.openSettings`
 * 打开它；`#55` 改版设置时替换这个文件的内容，入口不变。
 */
export function Settings({ dialog }: { dialog: RefObject<HTMLDialogElement | null> }) {
  const [theme, setTheme] = useState<Theme>(() =>
    preference("journal-theme", ["system", "light", "dark"], "system"),
  );
  const [density, setDensity] = useState<Density>(() =>
    preference("journal-density", ["standard", "compact"], "standard"),
  );
  useEffect(() => {
    const media = matchMedia("(prefers-color-scheme: dark)");
    const apply = () =>
      document.documentElement.classList.toggle(
        "dark",
        theme === "dark" || (theme === "system" && media.matches),
      );
    apply();
    media.addEventListener("change", apply);
    try {
      localStorage.setItem("journal-theme", theme);
    } catch {
      /* In-memory setting still works. */
    }
    return () => media.removeEventListener("change", apply);
  }, [theme]);
  useEffect(() => {
    document.documentElement.classList.toggle("compact", density === "compact");
    try {
      localStorage.setItem("journal-density", density);
    } catch {
      /* Optional persistence. */
    }
  }, [density]);
  return (
    <dialog
      ref={dialog}
      className="settings-dialog"
      aria-labelledby="settings-title"
      onClick={(event) => {
        if (event.target === dialog.current) {
          const box = dialog.current.getBoundingClientRect();
          if (
            event.clientX < box.left ||
            event.clientX > box.right ||
            event.clientY < box.top ||
            event.clientY > box.bottom
          )
            dialog.current.close();
        }
      }}
    >
      <header>
        <h2 id="settings-title">设置</h2>
        <button
          className="icon-button"
          aria-label="关闭设置"
          onClick={() => dialog.current?.close()}
        >
          <X />
        </button>
      </header>
      <fieldset>
        <legend>外观</legend>
        <div className="segmented" role="group" aria-label="外观">
          {(
            [
              ["light", "浅色", Sun],
              ["dark", "深色", Moon],
              ["system", "系统", Monitor],
            ] as const
          ).map(([value, label, Icon]) => (
            <button
              key={value}
              aria-pressed={theme === value}
              onClick={() => setTheme(value)}
            >
              <Icon />
              {label}
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend>显示密度</legend>
        <div className="segmented" role="group" aria-label="显示密度">
          {(
            [
              ["standard", "标准"],
              ["compact", "紧凑"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              aria-pressed={density === value}
              onClick={() => setDensity(value)}
            >
              {label}
            </button>
          ))}
        </div>
      </fieldset>
      <button
        className="button primary"
        onClick={() => dialog.current?.close()}
      >
        完成
      </button>
    </dialog>
  );
}
