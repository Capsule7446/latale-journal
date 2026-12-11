import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from "lucide-react";
import { useId, useState } from "react";
import { Button, Radio, RadioGroup } from "react-aria-components";
import { pageState, pageWindow } from "./catalog";
import type { Update } from "./navigation";

const SIZES = [10, 20, 40];

/**
 * 图鉴分页（评审记录第三十节 S3）：首页、上一页、页码、下一页、末页，加跳页和每页条数。
 * 页数不超过 5 时不画省略号；只有 1 页时四个翻页按钮都不可用。条数规则同道具图鉴现行：
 * 默认 10，可选 10／20／40，没有「加载更多」。
 */
export function ItemPager({
  params,
  total,
  update,
  label = "道具",
  prefix = "",
  sizes = SIZES,
}: {
  params: URLSearchParams;
  total: number;
  update: Update;
  label?: string;
  /** 网址参数前缀（`qpage`、`qsize`）；每页选项用 `sizes` 换。 */
  prefix?: string;
  sizes?: number[];
}) {
  const { page, size, pages, start } = pageState(params, total, prefix, sizes);
  const [jump, setJump] = useState("");
  const [error, setError] = useState("");
  const errorId = useId();
  const go = (next: number, count = size) => {
    setError("");
    setJump("");
    update({ [`${prefix}page`]: String(next), [`${prefix}size`]: String(count) });
  };
  const single = pages <= 1;
  return (
    <footer className="item-pager">
      <nav className="pager-pages" aria-label={`${label}分页`}>
        <Button
          className="pager-button"
          aria-label="首页"
          isDisabled={single || page <= 1}
          onPress={() => go(1)}
        >
          <ChevronsLeft aria-hidden="true" />
        </Button>
        <Button
          className="pager-button pager-step"
          aria-label="上一页"
          isDisabled={single || page <= 1}
          onPress={() => go(page - 1)}
        >
          <ChevronLeft aria-hidden="true" />
          <span className="pager-step-text">上一页</span>
        </Button>
        <span className="pager-numbers">
          {pageWindow(page, pages).map((value, index) =>
            value === null ? (
              <span key={`gap-${index}`} className="pager-gap" aria-hidden="true">
                …
              </span>
            ) : (
              <Button
                key={value}
                className="pager-button pager-number"
                aria-label={`第 ${value} 页`}
                aria-current={value === page ? "page" : undefined}
                onPress={() => go(value)}
              >
                {value}
              </Button>
            ),
          )}
        </span>
        <span className="pager-compact" aria-hidden="true">
          {page} / {pages}
        </span>
        <Button
          className="pager-button pager-step"
          aria-label="下一页"
          isDisabled={single || page >= pages}
          onPress={() => go(page + 1)}
        >
          <span className="pager-step-text">下一页</span>
          <ChevronRight aria-hidden="true" />
        </Button>
        <Button
          className="pager-button"
          aria-label="末页"
          isDisabled={single || page >= pages}
          onPress={() => go(pages)}
        >
          <ChevronsRight aria-hidden="true" />
        </Button>
      </nav>
      <div className="pager-side">
        {pages > 1 && (
          <form
            className="pager-jump"
            onSubmit={(event) => {
              event.preventDefault();
              if (!/^[1-9]\d*$/.test(jump) || Number(jump) > pages)
                setError(`请输入 1–${pages} 的整数。`);
              else go(Number(jump));
            }}
          >
            <label>
              <span>跳至</span>
              <input
                aria-label={`${label}跳转页码`}
                aria-invalid={!!error}
                aria-describedby={error ? errorId : undefined}
                inputMode="numeric"
                enterKeyHint="go"
                value={jump}
                onChange={(event) => setJump(event.target.value)}
              />
              <span>页</span>
            </label>
            {error && (
              <p className="validation" id={errorId} role="alert">
                {error}
              </p>
            )}
          </form>
        )}
        <RadioGroup
          className="pager-size"
          aria-label={`${label}每页条数`}
          orientation="horizontal"
          value={String(size)}
          onChange={(value) =>
            go(Math.floor(start / Number(value)) + 1, Number(value))
          }
        >
          <span>每页</span>
          <div className="segment">
            {sizes.map((count) => (
              <Radio key={count} value={String(count)} className="segment-item">
                {count}
              </Radio>
            ))}
          </div>
        </RadioGroup>
      </div>
    </footer>
  );
}
