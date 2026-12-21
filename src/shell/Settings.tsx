import { useId, useMemo, useState } from "react";
import type { ReactNode } from "react";
import {
  Button,
  Checkbox,
  Dialog,
  FileTrigger,
  Heading,
  Input,
  Label,
  Modal,
  ModalOverlay,
  Radio,
  RadioGroup,
  Switch,
  Tab,
  TabList,
  TabPanel,
  Tabs,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
} from "react-aria-components";
import { Monitor, Moon, Sun, X } from "lucide-react";
import type { RuleManifest } from "../../contracts/reading-rules-v1/types.d.ts";
import { formatCount } from "../format";
import type { Item } from "../item-data";
import type { ItemsRelease } from "../load-items";
import { useIconsNotice } from "../icons/use-icons";
import { useQuestsQuery } from "../quests/use-quests";
import {
  DIPLOMACY_LEVELS,
  bonusFormula,
  bonusGroupOf,
  bonusKey,
  bonusOptions,
  chooseBonus,
  chosenOption,
  isDiplomacyLevel,
  isListableBonus,
  parsePriceInput,
  setDiplomacy,
  setFashionValue,
  setRate,
  useSimSettings,
} from "../simulation/settings.ts";
import type { BonusGroupKey, BonusRow } from "../simulation/settings.ts";
import { useAllRuleRows, useRuleRowsByIds } from "../tabs/shared/rule-data";
import { useRuleQuery } from "../use-reading-rules";
import {
  PACKAGE_NAMES,
  PACKAGE_ORDER,
  formatBytes,
  iconsPackage,
  itemsPackage,
  packageTotal,
  questsPackage,
  rulesPackage,
  shortHash,
} from "./data-packages.ts";
import type { PackageId, PackageRow } from "./data-packages.ts";
import {
  DENSITIES,
  THEMES,
  parseConfig,
  resetAppearance,
  serializeConfig,
  setAppearance,
  useAppearance,
} from "./local-config.ts";

export type SettingsTab = "local" | "data-version";
const SETTINGS_TABS: readonly SettingsTab[] = ["local", "data-version"];

/** 类型守卫：`key` 是 `list` 里的一项（React Aria 的选择回调给的是宽类型的 Key）。 */
const oneOf = <T extends string>(list: readonly T[], key: unknown): key is T => list.some((item) => item === key);

/** 道具资料的读取状态与「检查资料更新」（重新读取入口）。 */
export type ItemsCheck = {
  status: "unconnected" | "loading" | "ready" | "error";
  error?: string;
  retry: () => void;
};

const DASH = "—";

/**
 * 设置：桌面是右侧抽屉，手机是底部弹层，两个页签「本机配置」「资料版本」。
 * 顶栏的「设置」按钮和首页、页脚的版本号都经 `ShellContext.openSettings` 打开；
 * 开关与页签由外壳持有，关闭后焦点回到打开它的那个控件（外壳负责）。
 */
export function Settings({
  open,
  tab,
  onTabChange,
  onClose,
  release,
  itemsById,
  check,
}: {
  open: boolean;
  tab: SettingsTab;
  onTabChange: (tab: SettingsTab) => void;
  onClose: () => void;
  release: ItemsRelease | undefined;
  itemsById: ReadonlyMap<string, Item>;
  check: ItemsCheck;
}) {
  return (
    <ModalOverlay
      className="settings-overlay"
      isOpen={open}
      onOpenChange={(next) => !next && onClose()}
      isDismissable
    >
      <Modal className="settings-modal">
        <Dialog className="settings-dialog">
          <header className="settings-head">
            <Heading slot="title">设置</Heading>
            <Button className="settings-close" aria-label="关闭设置" onPress={onClose}>
              <X aria-hidden="true" />
              关闭
            </Button>
          </header>
          <Tabs
            className="settings-tabs"
            selectedKey={tab}
            onSelectionChange={(key) => {
              if (oneOf(SETTINGS_TABS, key)) onTabChange(key);
            }}
          >
            <TabList className="settings-tab-list" aria-label="设置">
              <Tab id="local" className="settings-tab">
                本机配置
              </Tab>
              <Tab id="data-version" className="settings-tab">
                资料版本
              </Tab>
            </TabList>
            <TabPanel id="local" className="settings-panel">
              <LocalConfig release={release} itemsById={itemsById} />
            </TabPanel>
            <TabPanel id="data-version" className="settings-panel">
              <DataVersion release={release} check={check} />
            </TabPanel>
          </Tabs>
        </Dialog>
      </Modal>
    </ModalOverlay>
  );
}

/* ───────── 本机配置 ───────── */

function Section({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section className="set-section" aria-labelledby={id}>
      <h3 id={id}>{title}</h3>
      {children}
    </section>
  );
}

/** 一行：左标签、右值；`unproven` 的行置灰，值写「—」。 */
function Row({
  label,
  value,
  unproven,
  total,
  children,
}: {
  label: ReactNode;
  value?: ReactNode;
  unproven?: boolean;
  /** 加成合计行：值是算式，加粗，可折行。 */
  total?: boolean;
  children?: ReactNode;
}) {
  return (
    <div className="set-row" data-unproven={unproven || undefined} data-total={total || undefined}>
      <div className="set-row-label">{label}</div>
      {children && <div className="set-row-control">{children}</div>}
      {value !== undefined && <div className="set-row-value">{value}</div>}
    </div>
  );
}

/** 灰卡：一类加成一张。`unproven` 整卡置灰（值写「—」）。 */
function Card({
  group,
  title,
  unproven,
  children,
}: {
  group: string;
  title?: ReactNode;
  unproven?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="set-card" data-group={group} data-unproven={unproven || undefined}>
      {title && <div className="set-card-title">{title}</div>}
      {children}
    </div>
  );
}

type ItemsProps = { release: ItemsRelease | undefined; itemsById: ReadonlyMap<string, Item> };

function LocalConfig({ release, itemsById }: ItemsProps) {
  return (
    <>
      <Section title="显示">
        <AppearanceRows />
      </Section>
      <hr className="set-divider" />
      <Section title="模拟设置">
        <BonusRows release={release} itemsById={itemsById} />
        <SimulationRows />
      </Section>
      <ConfigActions />
    </>
  );
}

function AppearanceRows() {
  const { theme, density } = useAppearance();
  return (
    <>
      <div className="set-field-block">
        <div className="set-sub-label" id="set-theme-label">
          主题
        </div>
        <ToggleButtonGroup
          className="set-segmented"
          aria-labelledby="set-theme-label"
          selectionMode="single"
          disallowEmptySelection
          selectedKeys={[theme]}
          onSelectionChange={(keys) => {
            const [next] = keys;
            if (oneOf(THEMES, next)) setAppearance({ theme: next });
          }}
        >
          <ToggleButton id="system">
            <Monitor aria-hidden="true" />
            跟随系统
          </ToggleButton>
          <ToggleButton id="light">
            <Sun aria-hidden="true" />
            浅色
          </ToggleButton>
          <ToggleButton id="dark">
            <Moon aria-hidden="true" />
            深色
          </ToggleButton>
        </ToggleButtonGroup>
      </div>
      <div className="set-field-block">
        <div className="set-sub-label" id="set-density-label">
          密度
        </div>
        <ToggleButtonGroup
          className="set-segmented"
          aria-labelledby="set-density-label"
          selectionMode="single"
          disallowEmptySelection
          selectedKeys={[density]}
          onSelectionChange={(keys) => {
            const [next] = keys;
            if (oneOf(DENSITIES, next)) setAppearance({ density: next });
          }}
        >
          <ToggleButton id="standard">标准</ToggleButton>
          <ToggleButton id="compact">紧凑</ToggleButton>
        </ToggleButtonGroup>
      </div>
    </>
  );
}

/* ---- 成功率加成 ---- */

const SCOPE_TEXT: Partial<Record<BonusRow["appliesTo"], string>> = {
  forge: "强化",
  enchant: "镶嵌",
  both: "强化与镶嵌",
};
const percentText = (points: number) =>
  `+${Number.isInteger(points) ? points : points.toFixed(2).replace(/0+$/, "")}%`;

/** 「其他」这一组在界面上就是「面具」卡（勾选项），其余三组是单选卡。 */
const GROUPS: { key: BonusGroupKey; label: string; none: string }[] = [
  { key: "title", label: "称号", none: "不使用称号" },
  { key: "enchantTonic", label: "妙药", none: "不使用" },
  { key: "enchantElixir", label: "神药", none: "不使用" },
  { key: "other", label: "面具", none: "" },
];

function BonusRows({ release, itemsById }: ItemsProps) {
  const { settings, store } = useSimSettings();
  const manifest = release?.manifest;
  const sources = useAllRuleRows("successRateBonusSources", manifest);
  const rows = useMemo(
    () => (sources.status === "ready" ? sources.value.filter((row) => isListableBonus(row)) : []),
    [sources],
  );
  const titleIds = useMemo(
    () => rows.flatMap((row) => (row.source.kind === "title" ? [row.source.sourceId] : [])),
    [rows],
  );
  const titles = useRuleRowsByIds("titles", titleIds, titleIds.length ? manifest : undefined);
  const itemNames = useMemo(() => {
    const wanted = new Set(
      rows.flatMap((row) => (row.source.kind === "item" && row.source.item.id !== null ? [String(row.source.item.id)] : [])),
    );
    const names = new Map<string, string>();
    for (const id of wanted) {
      const item = itemsById.get(id);
      if (item) names.set(id, item.name);
    }
    return names;
  }, [rows, itemsById]);

  // 面具卡的副文案前面加「穿戴物 · 有效 N 天」：穿戴物取自道具放在装备栏，有效期取自使用效果的有效期（小时）。
  const itemIds = useMemo(
    () => rows.flatMap((row) => (row.source.kind === "item" && row.source.item.id !== null ? [row.source.item.id] : [])),
    [rows],
  );
  const useEffects = useRuleRowsByIds("itemUseEffects", itemIds, itemIds.length ? manifest : undefined);
  const wornItems = useMemo(() => {
    const worn = new Set<string>();
    for (const id of new Set(itemIds.map(String))) {
      const item = itemsById.get(id);
      if (item?.placement.status === "success" && item.placement.bag === "equipment") worn.add(id);
    }
    return worn;
  }, [itemIds, itemsById]);
  const maskFacts = (row: BonusRow): string[] => {
    if (row.source.kind !== "item" || row.source.item.id === null) return [];
    const facts: string[] = [];
    if (wornItems.has(String(row.source.item.id))) facts.push("穿戴物");
    const hours = useEffects.status === "ready" ? useEffects.value.get(row.source.item.id)?.validityHours : null;
    if (typeof hours === "number") facts.push(hours % 24 === 0 ? `有效 ${hours / 24} 天` : `有效 ${hours} 小时`);
    return facts;
  };

  const baseName = (row: BonusRow) => {
    const source = row.source;
    if (source.kind === "title")
      return (titles.status === "ready" && titles.value.get(source.sourceId)?.name) || `称号 ${source.sourceId}`;
    if (source.kind === "item") return (source.item.id !== null && itemNames.get(String(source.item.id))) || `道具 ${source.item.id ?? DASH}`;
    return `效果 ${source.sourceId}`;
  };
  // 称号可能同名（两个「幸运之术」），同名的都带上 ID 才分得出来。
  const titleCounts = new Map<string, number>();
  for (const row of rows)
    if (row.source.kind === "title") titleCounts.set(baseName(row), (titleCounts.get(baseName(row)) ?? 0) + 1);
  const sameNameTitles = new Set([...titleCounts].filter(([, count]) => count > 1).map(([name]) => name));
  const nameOf = (row: BonusRow) => {
    const name = baseName(row);
    return row.source.kind === "title" && sameNameTitles.has(name) ? `${name} 同名称号 · ID ${row.source.sourceId}` : name;
  };

  // 加成合计写成一行算式「称号 +5% + 妙药 +3% = +8%」（原型 BjfYN）；没选写「未选加成 = +0%」。
  // 强化和镶嵌吃的加成不同时（比如只选了镶嵌专用的称号）才分成两行，每行同样的写法。
  const formulaText = (scene: "forge" | "enchant") => {
    if (sources.status !== "ready") return DASH;
    const { terms, percentagePoints } = bonusFormula(sources.value, scene, settings.bonuses);
    if (terms.length === 0) return `未选加成 = ${percentText(0)}`;
    const labelOf = (row: BonusRow) => GROUPS.find((group) => group.key === bonusGroupOf(row))!.label;
    return `${terms.map(({ row, points }) => `${labelOf(row)} ${percentText(points)}`).join(" + ")} = ${percentText(percentagePoints)}`;
  };
  const forgeFormula = formulaText("forge");
  const enchantFormula = formulaText("enchant");

  const renderGroup = ({ key, label, none }: (typeof GROUPS)[number]) => {
        const members = rows.filter((row) => bonusGroupOf(row) === key);
        const keys = members.map(bonusKey);
        // 固定的几类没有来源时仍画一张卡，值写「—」，整卡置灰。
        if (members.length === 0)
          return (
            <Card key={key} group={key} title={label} unproven>
              <div className="set-card-empty">{DASH}</div>
            </Card>
          );
        if (key === "other")
          return (
            <Card key={key} group={key} title={label}>
              {members.map((row) => {
                const rowKey = bonusKey(row);
                return (
                  <Checkbox
                    key={rowKey}
                    className="set-check"
                    isSelected={settings.bonuses.includes(rowKey)}
                    onChange={(next) => store.update((s) => chooseBonus(s, keys, next ? rowKey : null))}
                  >
                    <span className="set-option-box" aria-hidden="true" />
                    <OptionText row={row} name={nameOf(row)} facts={maskFacts(row)} />
                  </Checkbox>
                );
              })}
            </Card>
          );
        // 同一互斥组里同增益（合并效果和加成都相同）的来源合成一项；旧配置里选的单个药算选中合并项。
        const options = bonusOptions(members);
        const chosen = chosenOption(options, settings.bonuses)?.key;
        const valueFirst = key === "enchantTonic" || key === "enchantElixir";
        return (
          <Card key={key} group={key}>
            <RadioGroup
              className="set-choice"
              aria-label={label}
              value={chosen ?? "none"}
              onChange={(next) => store.update((s) => chooseBonus(s, keys, next === "none" ? null : next))}
            >
              <Label className="set-card-title">{label}</Label>
              <div className="set-options">
                <Radio value="none" className="set-radio">
                  <span className="set-radio-name">{none}</span>
                </Radio>
                {options.map((option) => (
                  <Radio key={option.key} value={option.key} className="set-radio">
                    <OptionText
                      row={option.rows[0]!}
                      name={
                        option.rows.length > 1
                          ? `${label}类（${option.rows.map(nameOf).join("、")}）`
                          : nameOf(option.rows[0]!)
                      }
                      valueFirst={valueFirst}
                    />
                  </Radio>
                ))}
              </div>
            </RadioGroup>
          </Card>
        );
  };

  // 卡片顺序照原型：称号、妙药、神药、外交、时尚值、面具。
  return (
    <>
      <div className="set-sub-heading">成功率加成</div>
      {GROUPS.filter((group) => group.key !== "other").map(renderGroup)}
      <Card group="diplomacy" title="外交" unproven>
        <DiplomacyGroup who="balt" name="巴尔特" hint="锻造成功率" />
        <DiplomacyGroup who="mary" name="玛丽" hint="镶嵌成功率" />
      </Card>
      <FashionCard />
      {GROUPS.filter((group) => group.key === "other").map(renderGroup)}
      {forgeFormula === enchantFormula ? (
        <Row label="加成合计" value={forgeFormula} total />
      ) : (
        <>
          <Row label="加成合计 · 强化" value={forgeFormula} total />
          <Row label="加成合计 · 镶嵌" value={enchantFormula} total />
        </>
      )}
    </>
  );
}

/** 一个选项的两行：名称加成数；下面一行小灰字（原文写了加成就用原文，没有就写适用的场景）。 */
function OptionText({
  row,
  name,
  valueFirst,
  facts = [],
}: {
  row: BonusRow;
  name: string;
  valueFirst?: boolean;
  /** 放在副文案前面的事实（面具卡的「穿戴物」「有效 30 天」）。 */
  facts?: string[];
}) {
  const value = <span className="set-radio-value">{percentText(Number(row.addedPercent))}</span>;
  return (
    <span className="set-radio-name">
      <span className="set-radio-line">
        {valueFirst ? (
          <>
            {value} {name}
          </>
        ) : (
          <>
            {name} {value}
          </>
        )}
      </span>
      <span className="set-radio-sub">
        {[...facts, row.statedText ?? SCOPE_TEXT[row.appliesTo]].join(" · ")}
      </span>
    </span>
  );
}

function DiplomacyGroup({ who, name, hint }: { who: "balt" | "mary"; name: string; hint: string }) {
  const { settings, store } = useSimSettings();
  return (
    <div className="set-row set-diplomacy-row" data-unproven>
      <RadioGroup
        className="set-levels"
        aria-label={`外交 · ${name}`}
        orientation="horizontal"
        value={String(settings.diplomacy[who])}
        onChange={(next) => {
          const level = Number(next);
          if (isDiplomacyLevel(level)) store.update((s) => setDiplomacy(s, who, level));
        }}
      >
        <Label className="set-diplomacy-name">
          {name}
          <span className="set-hint">{hint}</span>
        </Label>
        <div className="set-level-list">
          {DIPLOMACY_LEVELS.map((level) => (
            <Radio key={level} value={String(level)} className="set-level">
              Lv{level}
            </Radio>
          ))}
        </div>
      </RadioGroup>
    </div>
  );
}

function FashionCard() {
  const { settings, store } = useSimSettings();
  const stored = settings.fashionValue;
  const [draft, setDraft] = useState(stored === null ? "" : String(stored));
  const [seen, setSeen] = useState(stored);
  // 导入、清空等从外面改了值时，输入框跟着变。
  if (seen !== stored) {
    setSeen(stored);
    setDraft(stored === null ? "" : String(stored));
  }
  const text = draft.trim();
  const invalid = text !== "" && !/^\d+$/.test(text);
  return (
    <Card group="fashion" unproven>
      <TextField
        className="set-field-stack"
        value={draft}
        isInvalid={invalid}
        inputMode="numeric"
        onChange={(next) => {
          setDraft(next);
          const trimmed = next.trim();
          if (trimmed === "") store.update((s) => setFashionValue(s, null));
          else if (/^\d+$/.test(trimmed) && Number.isSafeInteger(Number(trimmed)))
            store.update((s) => setFashionValue(s, Number(trimmed)));
        }}
      >
        <Label className="set-card-title">时尚值</Label>
        <Input className="set-input" autoComplete="off" placeholder={DASH} />
      </TextField>
    </Card>
  );
}

/* ---- 模拟设置：补石、人品爆发、人民币兑 Ely ---- */

function SimulationRows() {
  const { settings, store } = useSimSettings();
  const stored = settings.elyPerRmb;
  const [draft, setDraft] = useState(stored === null ? "" : String(stored));
  const [seen, setSeen] = useState(stored);
  if (seen !== stored) {
    setSeen(stored);
    setDraft(stored === null ? "" : String(stored));
  }
  const parsed = parsePriceInput(draft);
  const invalid = parsed.kind === "invalid" || (parsed.kind === "value" && parsed.value <= 0);
  return (
    <>
      <div className="set-sub-heading">保证成功率 100%（保底石）</div>
      <div className="set-row" data-unproven>
        <Switch className="set-switch" isDisabled aria-label="用 20% / 5% 镶嵌石补到 100%">
          <span className="set-switch-track" aria-hidden="true" />
          <span className="set-switch-label" aria-hidden="true">
            用 20% / 5% 镶嵌石补到 100%
          </span>
        </Switch>
        <div className="set-row-value">{DASH}</div>
      </div>
      <div className="set-field-block" data-unproven>
        <TextField className="set-field-stack" isDisabled>
          <Label className="set-sub-heading">人品爆发概率</Label>
          <div className="set-inline">
            <Input className="set-input" autoComplete="off" placeholder={DASH} />
            <span>%</span>
          </div>
        </TextField>
      </div>
      <div className="set-field-block">
        <TextField
          className="set-field-stack"
          value={draft}
          isInvalid={invalid}
          inputMode="decimal"
          onChange={(next) => {
            setDraft(next);
            const result = parsePriceInput(next);
            if (result.kind === "clear") store.update((s) => setRate(s, null));
            else if (result.kind === "value" && result.value > 0) store.update((s) => setRate(s, result.value));
          }}
        >
          <Label className="set-sub-heading">人民币兑 Ely</Label>
          <div className="set-inline">
            <span>1 元人民币 =</span>
            <Input className="set-input" autoComplete="off" placeholder={DASH} />
            <span>Ely</span>
          </div>
        </TextField>
      </div>
    </>
  );
}

/* ---- 导出、导入、清空 ---- */

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function ConfigActions() {
  const { settings, store } = useSimSettings();
  const appearance = useAppearance();
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="set-actions">
      <div className="set-action-row">
        <Button
          className="button"
          onPress={() => {
            setError(null);
            download("latale-journal-config.json", serializeConfig(appearance, settings));
          }}
        >
          导出
        </Button>
        <FileTrigger
          acceptedFileTypes={["application/json", ".json"]}
          onSelect={async (files) => {
            const file = files?.[0];
            if (!file) return;
            const result = parseConfig(await file.text().catch(() => ""));
            if (!result.ok) {
              setError(result.error);
              return;
            }
            setError(null);
            setAppearance(result.appearance);
            store.update((s) => ({ ...s, ...result.simulation }));
          }}
        >
          <Button className="button">导入</Button>
        </FileTrigger>
        <Button
          className="button set-clear"
          onPress={() => {
            setError(null);
            store.reset();
            resetAppearance();
          }}
        >
          清空本机配置
        </Button>
      </div>
      {error && (
        <p className="set-error" role="alert">
          导入失败：{error}
        </p>
      )}
    </div>
  );
}

/* ───────── 资料版本 ───────── */

type Loaded<T> = { status: "ready"; value: T } | { status: "pending" } | { status: "error" };

function DataVersion({ release, check }: { release: ItemsRelease | undefined; check: ItemsCheck }) {
  const manifest = release?.manifest;
  const rules = useRuleQuery<RuleManifest>(manifest, "settings\nmanifest", async (source) => (await source.reader()).manifest);
  const quests = useQuestsQuery("settings\nmanifest", async (source) => (await source.reader()).manifest);
  const icons = useIconsNotice();

  const loaded: Record<PackageId, Loaded<PackageRow>> = {
    items: manifest ? { status: "ready", value: itemsPackage(manifest) } : { status: "pending" },
    rules:
      rules.status === "ready"
        ? { status: "ready", value: rulesPackage(rules.value) }
        : rules.status === "error"
          ? { status: "error" }
          : { status: "pending" },
    quests:
      quests.status === "ready"
        ? { status: "ready", value: questsPackage(quests.value) }
        : quests.status === "error"
          ? { status: "error" }
          : { status: "pending" },
    icons:
      icons.status === "ready"
        ? { status: "ready", value: iconsPackage(icons.manifest) }
        : icons.status === "error"
          ? { status: "error" }
          : { status: "pending" },
  };
  const total = packageTotal(PACKAGE_ORDER.map((id) => (loaded[id].status === "ready" ? loaded[id].value : undefined)));

  return (
    <>
      <section className="set-current" aria-labelledby="set-current-label">
        <div className="set-current-head">
          <h3 id="set-current-label">当前使用</h3>
          {/* 联网状态胶囊（原型 uA2tu）：读取出错时胶囊本身是重试按钮；其余状态只是标签。 */}
          {release && check.status === "error" && (
            <Button className="set-net-pill" data-state="error" aria-label="读取出错，点按重试" onPress={check.retry}>
              读取出错
            </Button>
          )}
          {release && check.status === "loading" && (
            <span className="set-net-pill" data-state="loading">
              读取中
            </span>
          )}
          {release && check.status === "ready" && (
            <span className="set-net-pill" data-state="ready">
              联网
            </span>
          )}
        </div>
        <p className="set-current-version">{manifest?.gameVersion ?? DASH}</p>
        {/* 各包清单都没有日期字段，所以写「—」。 */}
        <p className="set-current-date">{DASH}</p>
        {release && check.error && (
          <p className="set-error" role="alert">
            {check.error}
          </p>
        )}
      </section>
      <hr className="set-divider" />
      <Section title="资料包">
        <table className="set-packages">
          <thead>
            <tr>
              <th scope="col">名称</th>
              <th scope="col">格式版本</th>
              <th scope="col">文件数</th>
              <th scope="col">大小</th>
            </tr>
          </thead>
          <tbody>
            {PACKAGE_ORDER.map((id) => {
              const state = loaded[id];
              const row = state.status === "ready" ? state.value : undefined;
              return (
                <tr key={id} data-package={id}>
                  <th scope="row">
                    <span className="set-package-name">{PACKAGE_NAMES[id]}</span>
                    <span className="set-hash">
                      {row ? shortHash(row.dataVersion) : state.status === "error" ? "读取失败" : DASH}
                    </span>
                  </th>
                  <td data-label="格式版本">{row?.format ?? DASH}</td>
                  <td data-label="文件数">{row ? formatCount(row.files) : DASH}</td>
                  <td data-label="大小">{row ? formatBytes(row.bytes) : DASH}</td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr data-package="total">
              <th scope="row">合计</th>
              <td />
              <td data-label="文件数">{total ? formatCount(total.files) : DASH}</td>
              <td data-label="大小">{total ? formatBytes(total.bytes) : DASH}</td>
            </tr>
          </tfoot>
        </table>
      </Section>
    </>
  );
}
