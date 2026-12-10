import { Link } from "react-aria-components";
import { areaHref, onlineFeatures } from "../shell/features";
import type { FeatureId } from "../shell/features";

/**
 * 装扮导航（pen 组件 ABKFc／ogwzA）：七个装扮类别各一个链接，当前页深底白字，手机横向滑动。
 * 只列已上线的类别，所以新类别上线（`features.ts` 的 `online`）后自动出现，不用改这里。
 * 站内跳转由外壳的 `RouterProvider` 走 pushState。
 */
export function FashionNav({ current }: { current: FeatureId }) {
  const features = onlineFeatures().filter((feature) => feature.group === "outfit");
  return (
    <nav className="fashion-nav" aria-label="装扮类别">
      {features.map((feature) => (
        <Link
          key={feature.id}
          id={`fashion-nav-${feature.id}`}
          className="fashion-nav-link"
          href={areaHref(feature.id)}
          aria-current={feature.id === current ? "page" : undefined}
        >
          {feature.label}
        </Link>
      ))}
    </nav>
  );
}
