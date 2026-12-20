import { Check, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { useMemo, useState } from "react";
import {
  Button,
  ListBox,
  ListBoxItem,
  Popover,
  Select,
  SelectValue,
} from "react-aria-components";
import type { ItemRef } from "../../../contracts/reading-rules-v1/types.d.ts";
import { useItemCatalog } from "../../item-catalog";
import { formatCooldown } from "../shared/format";
import { MaterialRow } from "../shared/RecipeBlock";
import { Empty, Retry } from "../../components";
import { useRelated } from "../shared/rule-data";
import {
  countedMembers,
  filterMembers,
  groupPageWindow,
  memberHasNoDetail,
  pageCount,
  pageSlice,
} from "./cooldown-group";
import type { GroupContext, GroupFilter } from "./cooldown-group";

const FILTERS: [GroupFilter, string][] = [
  ["all", "全部"],
  ["shorter", "冷却时间小于本件"],
];

function GroupTable({
  groupId,
  selfId,
  selfCooldown,
}: {
  groupId: number;
  selfId: number;
  selfCooldown: number | null;
}) {
  const result = useRelated("cooldownGroups", groupId);
  const catalog = useItemCatalog();
  const [filter, setFilter] = useState<GroupFilter>("all");
  const [draft, setDraft] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);

  const context = useMemo<GroupContext>(
    () => ({
      selfId,
      selfCooldown,
      nameOf: (item: ItemRef) =>
        item.id === null ? null : (catalog?.byId.get(String(item.id))?.name ?? null),
      hasNoDetail: (item: ItemRef) =>
        memberHasNoDetail(
          item,
          catalog?.byId ?? null,
          catalog?.manifest?.coverage.kind === "full-public",
        ),
    }),
    [catalog, selfCooldown, selfId],
  );
  const rows = useMemo(
    () =>
      result.status === "ready"
        ? filterMembers(result.value.members, context, filter, query)
        : [],
    [result, context, filter, query],
  );

  const total = useMemo(
    () => (result.status === "ready" ? countedMembers(result.value.members, context).length : 0),
    [result, context],
  );

  // 只被「使用后锁住」引用、没有成员的组不出行；除本件外没有成员也一样：整块不画。
  if (result.status !== "ready") {
    return result.status === "error" ? (
      <Empty title="资料读取失败" error action={<Retry onClick={result.retry} />}>
        {result.error}
      </Empty>
    ) : null;
  }
  if (total === 0) return null;
  const pages = pageCount(rows.length);
  const current = Math.min(page, pages);
  const shown = pageSlice(rows, current);
  const go = (next: number) => setPage(Math.min(Math.max(1, next), pages));

  return (
    <section className="rule-section cooldown-group" data-testid="cooldown-group">
      <div className="section-heading cooldown-group-head">
        <h3>同组道具</h3>
        <span className="cooldown-group-count" data-testid="cooldown-group-count">
          共 {rows.length.toLocaleString("en-US")} 件
        </span>
      </div>
      <div className="cooldown-group-tools">
        <Select
          className="cooldown-group-filter"
          aria-label="同组道具筛选"
          selectedKey={filter}
          onSelectionChange={(key) => {
            setFilter(key as GroupFilter);
            setPage(1);
          }}
        >
          <Button className="cooldown-group-select-button">
            <SelectValue />
            <ChevronDown aria-hidden="true" />
          </Button>
          <Popover className="cooldown-group-popover">
            <ListBox className="cooldown-group-listbox">
              {FILTERS.map(([id, label]) => (
                <ListBoxItem key={id} id={id} textValue={label} className="cooldown-group-option">
                  {label}
                  <Check aria-hidden="true" className="cooldown-group-option-check" />
                </ListBoxItem>
              ))}
            </ListBox>
          </Popover>
        </Select>
        <form
          className="cooldown-group-search"
          role="search"
          onSubmit={(event) => {
            event.preventDefault();
            setQuery(draft);
            setPage(1);
          }}
        >
          <input
            type="search"
            aria-label="搜索道具名称"
            placeholder="搜索道具名称"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
          />
          <Button type="submit" className="cooldown-group-submit">
            搜索
          </Button>
        </form>
      </div>
      {shown.length > 0 ? (
        <table className="rule-table cooldown-group-table">
          <thead>
            <tr>
              <th scope="col">道具</th>
              <th scope="col">冷却时间</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((member, index) => (
              <tr key={member.item.id ?? `hidden-${current}-${index}`}>
                <th scope="row">
                  <ul className="material-rows">
                    <MaterialRow item={member.item} />
                  </ul>
                </th>
                <td data-testid="cooldown-group-time">
                  {formatCooldown(member.cooldownTenthsOfSecond)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="cooldown-group-empty">—</p>
      )}
      {pages > 1 && (
        <nav className="cooldown-group-pager" aria-label="同组道具分页">
          <Button
            className="pager-button"
            aria-label="上一页"
            isDisabled={current <= 1}
            onPress={() => go(current - 1)}
          >
            <ChevronLeft aria-hidden="true" />
          </Button>
          {groupPageWindow(current, pages).map((value, index) =>
            value === null ? (
              <span key={`gap-${index}`} className="pager-gap" aria-hidden="true">
                …
              </span>
            ) : (
              <Button
                key={value}
                className="pager-button pager-number"
                aria-label={`第 ${value} 页`}
                aria-current={value === current ? "page" : undefined}
                onPress={() => go(value)}
              >
                {value}
              </Button>
            ),
          )}
          <Button
            className="pager-button"
            aria-label="下一页"
            isDisabled={current >= pages}
            onPress={() => go(current + 1)}
          >
            <ChevronRight aria-hidden="true" />
          </Button>
        </nav>
      )}
    </section>
  );
}

/**
 * 同组道具（使用效果标签，评审第十九节）：同组＝使用本件后进入冷却的道具，取本件的 `cooldownApplyGroupId`。
 * 没有锁定的组、查不到该组、或除本件外没有成员，整块不画。
 */
export function CooldownGroup({
  selfId,
  applyGroupId,
  selfCooldown,
}: {
  selfId: number;
  applyGroupId: number | null;
  selfCooldown: number | null;
}) {
  if (applyGroupId === null) return null;
  return <GroupTable groupId={applyGroupId} selfId={selfId} selfCooldown={selfCooldown} />;
}
