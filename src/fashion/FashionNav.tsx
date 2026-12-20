import { useLayoutEffect, useRef } from "react";
import { Link } from "react-aria-components";
import { areaHref, onlineFeatures } from "../shell/features";
import type { FeatureId } from "../shell/features";

/** 渐隐区宽度，同 styles.css 的 `--fade-l`／`--fade-r`（原型 ogwzA 的 eebth／icgdv，宽 32）。 */
const FADE = 32;
/** 当前项右缘落在渐隐区左边 1px（原型 e04sW：当前项右缘 325，右渐隐从 326 起）。 */
const CLEAR = 1;

/**
 * 装扮导航（pen 组件 ABKFc／ogwzA）：七个装扮类别各一个链接，当前页深底白字，手机横向滑动。
 * 只列已上线的类别，所以新类别上线（`features.ts` 的 `online`）后自动出现，不用改这里。
 * 站内跳转由外壳的 `RouterProvider` 走 pushState。
 * 手机放不下七项：还能往左／往右滑的一端渐隐（data-fade-l／data-fade-r），滑到头的一端不渐隐。
 * 打开时当前项已露全（不在渐隐区里）就不滚（原型名片、坐骑）；露不全才只动导航自己的横向滚动：
 * 让下一项也露全（原型动作美化滚到 160），下一项滑到底也露不全时只让当前项露全（武器皮肤 160），
 * 都不够就滑到底（脚底特效 220，右端渐隐关）。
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
      const max = list.scrollWidth - list.clientWidth;
      const left = link.offsetLeft;
      const right = left + link.offsetWidth;
      // 滚到 at 时这一段是否露全：两端渐隐只在还能往那边滑时才有。
      const clear = (at: number, from: number, to: number) =>
        from >= at + (at > 1 ? FADE : 0) &&
        to <= at + list.clientWidth - (at < max - 1 ? FADE : 0);
      // 让某一项的右缘落到右渐隐区左边要滚到的位置。
      const fit = (edge: number) => edge - (list.clientWidth - FADE - CLEAR);
      if (!clear(list.scrollLeft, left, right)) {
        let target = clear(0, left, right) ? 0 : Math.min(max, Math.max(0, fit(right)));
        const next = link.nextElementSibling as HTMLElement | null;
        if (target > 0 && next) {
          const further = fit(next.offsetLeft + next.offsetWidth);
          if (further <= max && clear(further, left, right)) target = Math.max(target, further);
        }
        list.scrollLeft = target;
      }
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
