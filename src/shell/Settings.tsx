import { useId, useMemo, useState } from "react";
import type { ReactNode } from "react";
import {
  Button,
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
import type { ItemsRelease } from "../load-items";
import { useIconsNotice } from "../icons/use-icons";
import { useQuestsQuery } from "../quests/use-quests";
import {
  DIPLOMACY_LEVELS,
  bonusKey,
  chooseBonus,
  hundredths,
  parsePriceInput,
  setDiplomacy,
  setFashionValue,
  setRate,
  totalBonus,
  useSimSettings,
} from "../simulation/settings.ts";
import type { BonusRow, DiplomacyLevel } from "../simulation/settings.ts";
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
  parseConfig,
  resetAppearance,
  serializeConfig,
  setAppearance,
  useAppearance,
} from "./local-config.ts";
import type { Density, Theme } from "./local-config.ts";

export type SettingsTab = "local" | "data-version";

/** 「检查资料更新」：由外壳从道具资料的读取状态传进来。 */
export type UpdateCheck = { loading: boolean; check: () => void };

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
  updateCheck,
}: {
  open: boolean;
  tab: SettingsTab;
  onTabChange: (tab: SettingsTab) => void;
  onClose: () => void;
  release: ItemsRelease | undefined;
  updateCheck?: UpdateCheck;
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
            <Button className="icon-button" aria-label="关闭设置" onPress={onClose}>
              <X aria-hidden="true" />
            </Button>
          </header>
          <Tabs
            className="settings-tabs"
            selectedKey={tab}
            onSelectionChange={(key) => onTabChange(key as SettingsTab)}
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
              <LocalConfig release={release} />
            </TabPanel>
            <TabPanel id="data-version" className="settings-panel">
              <DataVersion release={release} updateCheck={updateCheck} />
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
  children,
}: {
  label: ReactNode;
  value?: ReactNode;
  unproven?: boolean;
  children?: ReactNode;
}) {
  return (
    <div className="set-row" data-unproven={unproven || undefined}>
      <div className="set-row-label">{label}</div>
      {children && <div className="set-row-control">{children}</div>}
      {value !== undefined && <div className="set-row-value">{value}</div>}
    </div>
  );
}

function LocalConfig({ release }: { release: ItemsRelease | undefined }) {
  return (
    <>
      <Section title="外观">
        <AppearanceRows />
      </Section>
      <Section title="成功率加成">
        <BonusRows release={release} />
      </Section>
      <Section title="模拟设置">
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
      <Row label="主题">
        <ToggleButtonGroup
          className="set-segmented"
          aria-label="主题"
          selectionMode="single"
          disallowEmptySelection
          selectedKeys={[theme]}
          onSelectionChange={(keys) => {
            const [next] = keys;
            if (next) setAppearance({ theme: next as Theme });
          }}
        >
          <ToggleButton id="light">
            <Sun aria-hidden="true" />
            浅色
          </ToggleButton>
          <ToggleButton id="dark">
            <Moon aria-hidden="true" />
            深色
          </ToggleButton>
          <ToggleButton id="system">
            <Monitor aria-hidden="true" />
            跟随系统
          </ToggleButton>
        </ToggleButtonGroup>
      </Row>
      <Row label="密度">
        <ToggleButtonGroup
          className="set-segmented"
          aria-label="密度"
          selectionMode="single"
          disallowEmptySelection
          selectedKeys={[density]}
          onSelectionChange={(keys) => {
            const [next] = keys;
            if (next) setAppearance({ density: next as Density });
          }}
        >
          <ToggleButton id="standard">标准</ToggleButton>
          <ToggleButton id="compact">紧凑</ToggleButton>
        </ToggleButtonGroup>
      </Row>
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

type GroupKey = "title" | "enchantTonic" | "enchantElixir" | "other";
const GROUPS: { key: GroupKey; label: string }[] = [
  { key: "title", label: "称号" },
  { key: "enchantTonic", label: "妙药" },
  { key: "enchantElixir", label: "神药" },
  { key: "other", label: "其他" },
];

function groupOf(row: BonusRow): GroupKey {
  if (row.source.kind === "title") return "title";
  const group = row.exclusiveGroup.value;
  return group === "enchantTonic" || group === "enchantElixir" ? group : "other";
}

/** 设置里能选的来源：已证、加值合法、范围已知。未证的来源不出现，也就不会计入。 */
const selectable = (row: BonusRow) =>
  row.evidence === "verified" &&
  hundredths(row.addedPercent) !== null &&
  (row.appliesTo === "forge" || row.appliesTo === "enchant" || row.appliesTo === "both");

function BonusRows({ release }: { release: ItemsRelease | undefined }) {
  const { settings, store } = useSimSettings();
  const manifest = release?.manifest;
  const sources = useAllRuleRows("successRateBonusSources", manifest);
  const rows = useMemo(
    () => (sources.status === "ready" ? sources.value.filter(selectable) : []),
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
    if (wanted.size) for (const item of release?.items ?? []) if (wanted.has(item.id)) names.set(item.id, item.name);
    return names;
  }, [rows, release]);

  const nameOf = (row: BonusRow) => {
    const source = row.source;
    if (source.kind === "title")
      return (titles.status === "ready" && titles.value.get(source.sourceId)?.name) || `称号 ${source.sourceId}`;
    if (source.kind === "item") return (source.item.id !== null && itemNames.get(String(source.item.id))) || `道具 ${source.item.id ?? DASH}`;
    return `效果 ${source.sourceId}`;
  };

  const ready = sources.status === "ready";
  const total = (scene: "forge" | "enchant") =>
    ready ? percentText(totalBonus(sources.value, scene, settings.bonuses).percentagePoints) : DASH;

  return (
    <>
      {GROUPS.map(({ key, label }) => {
        const members = rows.filter((row) => groupOf(row) === key);
        // 没有资料的「其他」整块不画；固定的三组没有来源时仍画，值写「—」。
        if (key === "other" && members.length === 0) return null;
        const keys = members.map(bonusKey);
        const chosen = keys.find((candidate) => settings.bonuses.includes(candidate));
        if (members.length === 0) return <Row key={key} label={label} value={DASH} unproven />;
        return (
          <RadioGroup
            key={key}
            className="set-choice"
            aria-label={label}
            value={chosen ?? "none"}
            onChange={(next) => store.update((s) => chooseBonus(s, keys, next === "none" ? null : next))}
          >
            <Label className="set-choice-label">{label}</Label>
            <Radio value="none" className="set-radio">
              <span className="set-radio-name">不使用</span>
              <span className="set-radio-value">{DASH}</span>
            </Radio>
            {members.map((row) => (
              <Radio key={bonusKey(row)} value={bonusKey(row)} className="set-radio">
                <span className="set-radio-name">
                  {nameOf(row)}
                  {SCOPE_TEXT[row.appliesTo] && <span className="set-tag">{SCOPE_TEXT[row.appliesTo]}</span>}
                </span>
                <span className="set-radio-value">{percentText(Number(row.addedPercent))}</span>
              </Radio>
            ))}
          </RadioGroup>
        );
      })}
      <Row label="面具" value={DASH} unproven>
        <Switch className="set-switch" isDisabled aria-label="面具">
          <span className="set-switch-track" aria-hidden="true" />
        </Switch>
      </Row>
      <div className="set-diplomacy">
        <DiplomacyGroup who="balt" label="外交 · 巴尔特（锻造成功率）" />
        <DiplomacyGroup who="mary" label="外交 · 玛丽（镶嵌成功率）" />
      </div>
      <FashionRow />
      <Row label="加成合计 · 强化" value={total("forge")} />
      <Row label="加成合计 · 镶嵌" value={total("enchant")} />
    </>
  );
}

function DiplomacyGroup({ who, label }: { who: "balt" | "mary"; label: string }) {
  const { settings, store } = useSimSettings();
  return (
    <div className="set-row" data-unproven>
      <RadioGroup
        className="set-levels"
        aria-label={label}
        orientation="horizontal"
        value={String(settings.diplomacy[who])}
        onChange={(next) => store.update((s) => setDiplomacy(s, who, Number(next) as DiplomacyLevel))}
      >
        <Label className="set-row-label">{label}</Label>
        <div className="set-level-list">
          {DIPLOMACY_LEVELS.map((level) => (
            <Radio key={level} value={String(level)} className="set-level">
              Lv{level}
            </Radio>
          ))}
        </div>
      </RadioGroup>
      <div className="set-row-value">{DASH}</div>
    </div>
  );
}

function FashionRow() {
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
    <div className="set-row" data-unproven>
      <TextField
        className="set-field"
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
        <Label className="set-row-label">时尚值</Label>
        <Input className="set-input" autoComplete="off" />
      </TextField>
      <div className="set-row-value">{DASH}</div>
    </div>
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
      <Row label="用 20% / 5% 镶嵌石补到 100%" value={DASH} unproven>
        <Switch className="set-switch" isDisabled aria-label="用 20% / 5% 镶嵌石补到 100%">
          <span className="set-switch-track" aria-hidden="true" />
        </Switch>
      </Row>
      <div className="set-row" data-unproven>
        <TextField className="set-field" isDisabled>
          <Label className="set-row-label">人品爆发概率</Label>
          <Input className="set-input" autoComplete="off" />
        </TextField>
        <div className="set-row-value">{DASH}</div>
      </div>
      <div className="set-row">
        <TextField
          className="set-field"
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
          <Label className="set-row-label">1 元人民币兑 Ely</Label>
          <Input className="set-input" autoComplete="off" placeholder={DASH} />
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

function DataVersion({
  release,
  updateCheck,
}: {
  release: ItemsRelease | undefined;
  updateCheck?: UpdateCheck;
}) {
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
      <Section title="当前使用">
        <dl className="set-current">
          <div>
            <dt>游戏版本</dt>
            <dd>{manifest?.gameVersion ?? DASH}</dd>
          </div>
          <div>
            <dt>资料版本</dt>
            <dd>{manifest ? shortHash(manifest.dataVersion) : DASH}</dd>
          </div>
          {/* 各包清单都没有日期字段，所以写「—」。 */}
          <div>
            <dt>日期</dt>
            <dd>{DASH}</dd>
          </div>
        </dl>
      </Section>
      <Section title="资料包">
        <table className="set-packages">
          <thead>
            <tr>
              <th scope="col">资料包</th>
              <th scope="col">哈希</th>
              <th scope="col">大小</th>
              <th scope="col">格式版本</th>
              <th scope="col">文件数</th>
            </tr>
          </thead>
          <tbody>
            {PACKAGE_ORDER.map((id) => {
              const state = loaded[id];
              const row = state.status === "ready" ? state.value : undefined;
              return (
                <tr key={id} data-package={id}>
                  <th scope="row">{PACKAGE_NAMES[id]}</th>
                  <td data-label="哈希" className="set-hash">
                    {row ? shortHash(row.dataVersion) : state.status === "error" ? "读取失败" : DASH}
                  </td>
                  <td data-label="大小">{row ? formatBytes(row.bytes) : DASH}</td>
                  <td data-label="格式版本">{row?.format ?? DASH}</td>
                  <td data-label="文件数">{row ? row.files.toLocaleString("zh-CN") : DASH}</td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr data-package="total">
              <th scope="row">合计</th>
              <td className="set-hash" />
              <td data-label="大小">{total ? formatBytes(total.bytes) : DASH}</td>
              <td />
              <td data-label="文件数">{total ? total.files.toLocaleString("zh-CN") : DASH}</td>
            </tr>
          </tfoot>
        </table>
      </Section>
      {updateCheck && (
        <div className="set-actions">
          <Button
            className="button"
            isDisabled={updateCheck.loading}
            onPress={updateCheck.check}
          >
            检查资料更新
          </Button>
        </div>
      )}
    </>
  );
}
