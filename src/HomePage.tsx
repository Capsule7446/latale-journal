import { useEffect } from "react";
import { Button, Link } from "react-aria-components";
import { ArrowUpRight } from "lucide-react";
import type { Manifest } from "../contracts/items-v1/types.d.ts";
import { FEATURE_ICONS } from "./shell/feature-icons";
import { areaHref, countText, visibleGroups } from "./shell/features";
import { useShell } from "./shell/shell-context";

type Items = {
  status: "unconnected" | "loading" | "ready" | "error";
  /** 已验证的道具资料清单；读取中可能先于道具资料本身到。 */
  manifest?: Manifest;
  retry: () => void;
};

/** 左右装饰图：同一张图，右边镜像，所以天然对称、底边对齐。 */
function Decoration({ side }: { side: "left" | "right" }) {
  return (
    <svg
      className={`home-deco deco-${side}`}
      viewBox="0 0 480 320"
      aria-hidden="true"
      focusable="false"
    >
      {[
        ["#e5484d", 214],
        ["#f5a524", 194],
        ["#f2d33f", 174],
        ["#46a758", 154],
        ["#3e63dd", 134],
        ["#8e4ec6", 114],
      ].map(([color, radius]) => (
        <path
          key={color}
          d={`M${240 - Number(radius)} 320 A${radius} ${radius} 0 0 1 ${240 + Number(radius)} 320`}
          fill="none"
          stroke={String(color)}
          strokeWidth="20"
          opacity="0.85"
        />
      ))}
      <g fill="#fff" stroke="#d9dde3" strokeWidth="2">
        <ellipse cx="72" cy="296" rx="64" ry="22" />
        <ellipse cx="112" cy="284" rx="40" ry="20" />
        <ellipse cx="408" cy="296" rx="64" ry="22" />
        <ellipse cx="368" cy="284" rx="40" ry="20" />
      </g>
    </svg>
  );
}

/** 状态行：「已接入 N 条基础道具 · 11.2.1.1」（与图鉴页同写法，A11），点版本号打开资料版本。没有资料写「—」。 */
function StatusRow({ items }: { items: Items }) {
  const { gameVersion, openSettings } = useShell();
  const coverage = items.manifest?.coverage;
  let content;
  if (coverage && gameVersion) {
    const total = coverage.count.toLocaleString("zh-CN");
    const count =
      coverage.kind === "producer-test-subset"
        ? `${total} / ${coverage.fullPublicCount.toLocaleString("zh-CN")}`
        : total;
    content = (
      <>
        已接入 {count} 条基础道具 ·{" "}
        <Button className="version-link" onPress={() => openSettings("data-version")}>
          {gameVersion}
        </Button>
      </>
    );
  } else if (items.status === "loading") content = "正在读取资料…";
  else if (items.status === "error")
    content = (
      <>
        资料加载失败{" "}
        <Button className="version-link" onPress={items.retry}>
          重试
        </Button>
      </>
    );
  else content = "—";
  return (
    <p id="data-status" className="home-status" role="status">
      {coverage && gameVersion && <span className="status-dot" aria-hidden="true" />}
      <span>{content}</span>
    </p>
  );
}

export function HomePage({ items }: { items: Items }) {
  const { counts } = useShell();
  useEffect(() => {
    const previous = document.title;
    document.title = "彩虹岛手札";
    return () => {
      document.title = previous;
    };
  }, []);
  return (
    <main id="main-content" className="home-page">
      <section className="home-hero">
        <Decoration side="left" />
        <div className="home-heading">
          <h1>彩虹岛手札</h1>
          <StatusRow items={items} />
        </div>
        <Decoration side="right" />
      </section>
      <div className="home-browse">
        <div className="home-browse-head">
          <h2>浏览资料库</h2>
          <hr />
        </div>
        <div className="home-groups">
          {visibleGroups().map((group) => (
            <section
              key={group.id}
              className={`home-group group-${group.id}`}
              aria-labelledby={`home-group-${group.id}`}
            >
              <h3 id={`home-group-${group.id}`}>{group.label}</h3>
              <ul>
                {group.features.map((feature) => {
                  const Icon = FEATURE_ICONS[feature.id];
                  return (
                    <li key={feature.id}>
                      <Link id={`home-card-${feature.id}`} className="home-card" href={areaHref(feature.id)}>
                        <span className="home-card-top">
                          <span className="feature-icon">
                            <Icon aria-hidden="true" />
                          </span>
                          <span className="home-arrow">
                            <ArrowUpRight aria-hidden="true" />
                          </span>
                        </span>
                        <span className="feature-text">
                          <span className="feature-name">{feature.label}</span>
                          <span className="feature-count">{countText(feature, counts[feature.id])}</span>
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      </div>
    </main>
  );
}
