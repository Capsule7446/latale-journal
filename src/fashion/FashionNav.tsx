import { useLayoutEffect, useRef } from "react";
import { Link } from "react-aria-components";
import { areaHref, onlineFeatures } from "../shell/features";
import type { FeatureId } from "../shell/features";

/**
 * 装扮导航（pen 组件 ABKFc／ogwzA）：七个装扮类别各一个链接，当前页深底白字，手机横向滑动。
 * 只列已上线的类别，所以新类别上线（`features.ts` 的 `online`）后自动出现，不用改这里。
 * 站内跳转由外壳的 `RouterProvider` 走 pushState。
 * 手机放不下七项：打开时把导航滚到当前项，让它完整露出（只动导航自己的横向滚动，不动页面）；
 * 还能往左／往右滑的一端渐隐（data-fade-l／data-fade-r），滑到头的一端不渐隐。
 */
export function FashionNav({ current }: { current: FeatureId }) {
  const features = onlineFeatures().filter((feature) => feature.group === "outfit");
  const nav = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const list = nav.current;
    if (!list) return;
    const sync = () => {
      const max = list.scrollWidth - list.clientWidth;
      list.toggleAttribute("data-fade-l", list.scrollLeft > 1);
      list.toggleAttribute("data-fade-r", list.scrollLeft < max - 1);
    };
    const link = list.querySelector<HTMLElement>('[aria-current="page"]');
    if (link) {
      const centered = link.offsetLeft - (list.clientWidth - link.offsetWidth) / 2;
      list.scrollLeft = Math.max(0, centered);
    }
    sync();
    list.addEventListener("scroll", sync, { passive: true });
    window.addEventListener("resize", sync);
    return () => {
      list.removeEventListener("scroll", sync);
      window.removeEventListener("resize", sync);
    };
  }, [current]);
  return (
    <nav ref={nav} className="fashion-nav" aria-label="装扮类别">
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
