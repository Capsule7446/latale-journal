import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode, RefObject } from "react";
import { Button, Link, RouterProvider } from "react-aria-components";
import {
  Check,
  ChevronDown,
  House,
  BookOpen,
  LayoutGrid,
  Rainbow,
  Settings as GearIcon,
  X,
} from "lucide-react";
import { viewPatch } from "../beauty";
import type { Manifest } from "../../contracts/items-v1/types.d.ts";
import type { Item } from "../item-data";
import type { ItemsRelease } from "../load-items";
import { NARROW_QUERY } from "../media";
import type { Update } from "../navigation";
import { FEATURE_ICONS } from "./feature-icons";
import {
  areaHref,
  countText,
  inAllFeatures,
  resolveArea,
  visibleGroups,
} from "./features";
import type { AreaId } from "./features";
import { iconsNoticeText } from "../icons/icon-text";
import { useIconsNotice } from "../icons/use-icons";
import { ShellContext } from "./shell-context";
import { Settings } from "./Settings";
import type { ItemsCheck, SettingsTab } from "./Settings";
import { useApplyAppearance } from "./local-config.ts";
import { useFeatureCounts } from "./use-feature-counts";
import type { FeatureCounts } from "./use-feature-counts";

const inside = (box: HTMLElement | null, node: EventTarget | null) =>
  !!box && node instanceof Node && box.contains(node);

/**
 * 外壳：桌面顶栏＋「全部功能」下拉，手机顶栏＋底栏＋底部弹层，页脚，设置。
 * 页面主体（`children`）自己带 `<main id="main-content">`。
 *
 * 导航：所有站内链接都用 React Aria 的 `Link`，普通点击走 `navigate`（pushState，后退回到原处），
 * Ctrl／Cmd／中键仍由浏览器在新标签打开。页面入口见 `features.ts`。
 */
export function Shell({
  params,
  update,
  items,
  itemsById,
  manifest,
  itemsCheck,
  children,
}: {
  params: URLSearchParams;
  update: Update;
  /** 道具资料，设置的「资料版本」页用。 */
  items: ItemsRelease | undefined;
  /** 同一份道具资料按编号查，设置的成功率加成取道具名称和装备栏用。 */
  itemsById: ReadonlyMap<string, Item>;
  /** 道具资料清单（读取中可能先于 `items` 到），版本号和功能计数用。 */
  manifest: Manifest | undefined;
  /** 道具资料的读取状态与重新检查，设置的「资料版本」页用。 */
  itemsCheck: ItemsCheck;
  children: ReactNode;
}) {
  const area = resolveArea(params);
  const [menuOpen, setMenuOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTab>("local");
  // 打开设置前焦点在哪个控件上（顶栏「设置」、版本号……），关闭后还给它。
  const settingsOpener = useRef<HTMLElement | null>(null);
  useApplyAppearance();
  const desktopTrigger = useRef<HTMLButtonElement>(null);
  const mobileTrigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const counts = useFeatureCounts(manifest, area === "home" || menuOpen);
  const search = params.toString();

  const navigate = useCallback(
    (to: string) => {
      const target = new URL(to, location.origin);
      const next = resolveArea(target.searchParams);
      // 已在该功能：什么也不做（和旧侧栏一致），不丢当前的筛选、详情。
      if (next === resolveArea(new URLSearchParams(location.search))) return;
      update(viewPatch(new URLSearchParams(location.search), Object.fromEntries(target.searchParams)), true);
    },
    [update],
  );

  const focusTrigger = useCallback(() => {
    const visible = [desktopTrigger, mobileTrigger].find(
      (ref) => ref.current && ref.current.getClientRects().length > 0,
    );
    visible?.current?.focus();
  }, []);
  const closeMenu = useCallback(
    (returnFocus: boolean) => {
      setMenuOpen(false);
      if (returnFocus) focusTrigger();
    },
    [focusTrigger],
  );
  const toggleMenu = () => {
    if (menuOpen) closeMenu(true);
    else {
      if (!matchMedia(NARROW_QUERY).matches && scrollY > 0) scrollTo({ top: 0 });
      setMenuOpen(true);
    }
  };

  // 换了页面就收起菜单。
  useEffect(() => setMenuOpen(false), [search]);
  // 打开后：Esc 关闭并把焦点还给按钮；焦点移出菜单（Tab 走出去）就收起，不抢焦点。
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      closeMenu(true);
    };
    const onFocusIn = (event: FocusEvent) => {
      if (
        !inside(panel.current, event.target) &&
        !inside(desktopTrigger.current, event.target) &&
        !inside(mobileTrigger.current, event.target)
      )
        setMenuOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("focusin", onFocusIn);
    // 手机弹层盖在页面上，键盘用户从按钮进不了它，所以把焦点放到弹层里。
    if (matchMedia(NARROW_QUERY).matches) panel.current?.focus();
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("focusin", onFocusIn);
    };
  }, [menuOpen, closeMenu]);

  const closeSettings = useCallback(() => {
    setSettingsOpen(false);
    const opener = settingsOpener.current;
    settingsOpener.current = null;
    // 等对话框收起、页面恢复可聚焦后再还焦点。
    if (opener) setTimeout(() => opener.isConnected && opener.focus(), 0);
  }, []);

  const api = useMemo(
    () => ({
      area,
      counts,
      gameVersion: manifest?.gameVersion,
      openSettings: (section?: "data-version") => {
        setMenuOpen(false);
        if (!settingsOpener.current && document.activeElement instanceof HTMLElement)
          settingsOpener.current = document.activeElement;
        setSettingsTab(section ?? "local");
        setSettingsOpen(true);
      },
    }),
    [area, counts, manifest?.gameVersion],
  );

  const allFeaturesCurrent = inAllFeatures(area);
  const triggerProps = (ref: RefObject<HTMLButtonElement | null>) => ({
    ref,
    "aria-expanded": menuOpen,
    "aria-controls": menuOpen ? "all-features" : undefined,
    onPress: toggleMenu,
  });

  return (
    <RouterProvider navigate={navigate}>
      <ShellContext.Provider value={api}>
        <a className="skip-link" href="#main-content">
          跳到内容
        </a>
        <div className="app-frame">
          <header className="site-header">
            <div className="header-inner">
            <div className="brand-group">
              <Link id="shell-brand" className="brand" href={areaHref("home")} aria-label="彩虹岛手札首页">
                <Rainbow aria-hidden="true" />
                <strong>彩虹岛手札</strong>
              </Link>
              <span className="brand-sub">资料库</span>
            </div>
            <nav className="top-nav" aria-label="主导航">
              <Link
                id="shell-nav-items"
                className="top-link"
                href={areaHref("items")}
                aria-current={area === "items" ? "page" : undefined}
              >
                道具图鉴
              </Link>
              <Button
                id="shell-nav-all"
                className="top-link top-trigger"
                data-current={allFeaturesCurrent || undefined}
                data-open={menuOpen || undefined}
                {...triggerProps(desktopTrigger)}
              >
                全部功能
                <ChevronDown aria-hidden="true" className="chevron" />
              </Button>
            </nav>
            {menuOpen && (
              <>
                <div className="shell-mask" onClick={() => closeMenu(true)} aria-hidden="true" />
                <div
                  id="all-features"
                  className="all-features"
                  role="region"
                  aria-label="全部功能"
                  tabIndex={-1}
                  ref={panel}
                >
                  <div className="sheet-head">
                    <h2>全部功能</h2>
                    <Button className="sheet-close" aria-label="关闭全部功能" onPress={() => closeMenu(true)}>
                      <X aria-hidden="true" />
                      <span>关闭</span>
                    </Button>
                  </div>
                  <AllFeatures area={area} counts={counts} />
                </div>
              </>
            )}
            <Button
              id="shell-settings"
              className="top-link settings-trigger"
              aria-label="设置"
              aria-haspopup="dialog"
              onPress={() => api.openSettings()}
            >
              <GearIcon aria-hidden="true" />
              <span>设置</span>
            </Button>
            </div>
          </header>
          <div className="site-layout">{children}</div>
          <footer className="site-footer">
            <div className="footer-inner">
              <span className="footer-brand">
                <Rainbow aria-hidden="true" />
                <span>彩虹岛手札</span>
              </span>
              <IconsNotice />
            </div>
          </footer>
        </div>
        <nav className="bottom-bar" aria-label="底栏">
          <BottomTab
            id="shell-tab-home"
            href={areaHref("home")}
            current={area === "home" && !menuOpen}
            icon={House}
          >
            首页
          </BottomTab>
          <BottomTab
            id="shell-tab-items"
            href={areaHref("items")}
            current={area === "items" && !menuOpen}
            icon={BookOpen}
          >
            道具图鉴
          </BottomTab>
          <Button
            id="shell-tab-all"
            className="bottom-tab"
            data-current={allFeaturesCurrent || menuOpen || undefined}
            {...triggerProps(mobileTrigger)}
          >
            <span className="tab-icon">
              <LayoutGrid aria-hidden="true" />
            </span>
            <span>全部功能</span>
          </Button>
        </nav>
        <Settings
          open={settingsOpen}
          tab={settingsTab}
          onTabChange={setSettingsTab}
          onClose={closeSettings}
          release={items}
          itemsById={itemsById}
          check={itemsCheck}
        />
      </ShellContext.Provider>
    </RouterProvider>
  );
}

/** 图标资料是测试子集、候选包或读取失败时，在页脚标出（原「页面预览」条里的提示）。 */
function IconsNotice() {
  const notice = useIconsNotice();
  const text =
    notice.status === "ready"
      ? iconsNoticeText(notice.manifest)
      : notice.status === "error"
        ? `图标资料读取失败：${notice.message}`
        : null;
  return text ? (
    <span data-testid="icons-notice" role="note">
      {text}
    </span>
  ) : null;
}

function BottomTab({
  id,
  href,
  current,
  icon: Icon,
  children,
}: {
  id: string;
  href: string;
  current: boolean;
  icon: typeof House;
  children: ReactNode;
}) {
  return (
    <Link
      id={id}
      className="bottom-tab"
      href={href}
      data-current={current || undefined}
      aria-current={current ? "page" : undefined}
    >
      <span className="tab-icon">
        <Icon aria-hidden="true" />
      </span>
      <span>{children}</span>
    </Link>
  );
}

function AllFeatures({
  area,
  counts,
}: {
  area: AreaId;
  counts: FeatureCounts;
}) {
  return (
    <div className="feature-groups">
      {visibleGroups().map((group) => (
        <section key={group.id} className={`feature-group group-${group.id}`} aria-labelledby={`feature-group-${group.id}`}>
          <h3 id={`feature-group-${group.id}`}>{group.label}</h3>
          <ul>
            {group.features.map((feature) => {
              const Icon = FEATURE_ICONS[feature.id];
              const current = area === feature.id;
              return (
                <li key={feature.id}>
                  <Link
                    id={`shell-menu-${feature.id}`}
                    className="feature-link"
                    href={areaHref(feature.id)}
                    aria-current={current ? "page" : undefined}
                  >
                    <span className="feature-icon">
                      <Icon aria-hidden="true" />
                    </span>
                    <span className="feature-text">
                      <span className="feature-name">{feature.label}</span>
                      {group.id !== "outfit" && (
                        <span className="feature-count">{countText(feature, counts[feature.id])}</span>
                      )}
                    </span>
                    {current && <Check aria-hidden="true" className="feature-check" />}
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
