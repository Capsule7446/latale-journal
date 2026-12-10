import type { ReactNode } from "react";
import { Button } from "react-aria-components";

/**
 * 装扮格（pen 组件 EGBQw／OFgAf）：图｜名称｜「品质 · 概率」。
 * 没有名称的类别（个人名片）不传 `name`；伤害数字、脚底特效不传 `caption`。
 * 整格是一个按钮，点开弹窗。
 */
export function FashionCard({
  id,
  icon,
  name,
  caption,
  selected,
  onPress,
  data,
}: {
  id: string;
  icon: ReactNode;
  name?: string;
  caption?: string;
  selected?: boolean;
  onPress: () => void;
  data?: Record<string, string | number>;
}) {
  return (
    <Button
      id={id}
      className="fashion-card"
      data-selected={selected || undefined}
      onPress={onPress}
      {...Object.fromEntries(Object.entries(data ?? {}).map(([key, value]) => [`data-${key}`, value]))}
    >
      <span className="fashion-card-icon">{icon}</span>
      {name !== undefined && <span className="fashion-card-name game-name">{name}</span>}
      {caption !== undefined && <span className="fashion-card-caption">{caption}</span>}
    </Button>
  );
}

export function FashionGrid({ children, busy }: { children: ReactNode; busy?: boolean }) {
  return (
    <div className="fashion-grid" aria-busy={busy || undefined}>
      {children}
    </div>
  );
}
