import { Check, ChevronDown, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from "lucide-react";
import { useId, useState } from "react";
import {
  Button,
  ListBox,
  ListBoxItem,
  Popover,
  Select,
  SelectValue,
} from "react-aria-components";
import { PAGE_SIZES, pageState, pageWindow } from "./catalog";
import type { Update } from "./navigation";

/**
 * 分页条（评审记录第三十节 S3，设计验收 A24／A25）：首页、上一页、页码、下一页、末页、跳页，
 * 桌面右侧是「每页 N 条」下拉；手机写「第 N / M 页」，下一行只放跳页，不放每页控件。
 * 页数不超过 5 时不画省略号；只有 1 页时四个翻页按钮都不可用。没有「加载更多」。
 *
 * 道具、任务、装扮等列表共用：`prefix` 给网址参数加前缀（`qpage`、`qsize`），`sizes` 换每页选项。
 */
export function ItemPager({
  params,
  total,
  update,
  label = "道具",
  prefix = "",
  sizes = PAGE_SIZES,
}: {
  params: URLSearchParams;
  total: number;
  update: Update;
  label?: string;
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
      <div className="pager-main">
        <nav className="pager-pages" aria-label={`${label}分页`}>
          <Button
            className="pager-button pager-edge"
            aria-label="首页"
            isDisabled={single || page <= 1}
            onPress={() => go(1)}
          >
            <ChevronsLeft aria-hidden="true" className="pager-edge-icon" />
            <span className="pager-edge-text" aria-hidden="true">
              首页
            </span>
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
            第 {page} / {pages} 页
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
            className="pager-button pager-edge"
            aria-label="末页"
            isDisabled={single || page >= pages}
            onPress={() => go(pages)}
          >
            <ChevronsRight aria-hidden="true" className="pager-edge-icon" />
            <span className="pager-edge-text" aria-hidden="true">
              末页
            </span>
          </Button>
        </nav>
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
      </div>
      <Select
        className="pager-size"
        aria-label={`${label}每页条数`}
        selectedKey={String(size)}
        onSelectionChange={(key) =>
          go(Math.floor(start / Number(key)) + 1, Number(key))
        }
      >
        <Button className="pager-size-trigger">
          <span>
            每页 <SelectValue className="pager-size-value">{size}</SelectValue> 条
          </span>
          <ChevronDown aria-hidden="true" className="select-arrow" />
        </Button>
        <Popover className="select-popover pager-size-popover" placement="top end">
          <ListBox className="select-list">
            {sizes.map((count) => (
              <ListBoxItem
                key={count}
                id={String(count)}
                className="select-item"
                textValue={`${count} 条`}
              >
                {({ isSelected }) => (
                  <>
                    {count} 条
                    {isSelected && <Check aria-hidden="true" className="select-check" />}
                  </>
                )}
              </ListBoxItem>
            ))}
          </ListBox>
        </Popover>
      </Select>
    </footer>
  );
}
