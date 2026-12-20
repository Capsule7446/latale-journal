import type { ReactNode } from "react";
import { Button, Link } from "react-aria-components";
import { ArrowLeft, ArrowRight, ChevronLeft } from "lucide-react";
import { useTabEnv } from "../shared/rule-data";

/**
 * 强化／升阶标签里的子页（评审第十六节；J#58）：主页是配方块，「各级详情」「试算」是子页。
 * 子页写进网址（`sub=stages|sim`），后退回到原处；换标签、换道具时清掉（见 ItemDetails、navigation）。
 */
export const SUB_PARAM = "sub";
export type SubPage = "stages" | "sim";

export function useSubPage(): SubPage | null {
  const value = useTabEnv().params.get(SUB_PARAM);
  return value === "stages" || value === "sim" ? value : null;
}

/** 进入子页的入口：真链接（可在新标签打开），普通点击走 `update` 推一条历史。 */
export function SubLink({
  sub,
  patch = {},
  children,
  testId,
  className = "sub-link",
}: {
  sub: SubPage;
  /** 进入时一并写进网址的参数，如试算要带上本标签的方案。 */
  patch?: Record<string, string | null>;
  children: ReactNode;
  testId?: string;
  /** 默认是普通入口；觉醒的「洗练试算」用胶囊（`sub-link sub-link-capsule`），镶嵌的属性行用 `enchant-row-link`。 */
  className?: string;
}) {
  const { params, update } = useTabEnv();
  const next = new URLSearchParams(params);
  next.set(SUB_PARAM, sub);
  for (const [key, value] of Object.entries(patch)) {
    if (value === null) next.delete(key);
    else next.set(key, value);
  }
  return (
    <Link
      className={className}
      href={`?${next}`}
      data-testid={testId}
      onPress={() => {
        update({ [SUB_PARAM]: sub, ...patch }, true);
        // 记一笔：这条历史是从主页进来的，子页里的「返回」可以直接后退。
        history.replaceState(
          { ...history.state, journal: { ...history.state?.journal, subEntered: true } },
          "",
        );
      }}
    >
      {children}
    </Link>
  );
}

/** 标题行右边的入口：白底描边胶囊，文字后带「→」（强化的「各级详情」「试算」、升阶的「试算」）。 */
export function SubEntry(props: Omit<Parameters<typeof SubLink>[0], "className">) {
  const { children, ...rest } = props;
  return (
    <SubLink {...rest} className="sub-link sub-link-outline">
      {children}
      <ArrowRight aria-hidden="true" />
    </SubLink>
  );
}

/** 子页左上角的「‹ 返回」：从主页进来就后退（恢复主页位置），直接打开的子页则清掉 `sub`。 */
export function SubBack({ arrow = false }: { arrow?: boolean } = {}) {
  const { update } = useTabEnv();
  const Icon = arrow ? ArrowLeft : ChevronLeft;
  return (
    <Button
      className="sub-back"
      data-testid="sub-back"
      onPress={() => {
        if (history.state?.journal?.subEntered) history.back();
        else update({ [SUB_PARAM]: null });
      }}
    >
      <Icon aria-hidden="true" />
      返回
    </Button>
  );
}
