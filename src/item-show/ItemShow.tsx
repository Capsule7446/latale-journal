import { Fragment } from "react";
import type { Manifest } from "../../contracts/items-v1/types.d.ts";
import type { RuleRows } from "../../contracts/reading-rules-v1/types.d.ts";
import type { Item } from "../item-data";
import { useRuleRow } from "../use-reading-rules";
import type { RuleResult } from "../use-reading-rules";
import { TitleBookGrants } from "../tabs/consume/TitleBookGrants";
import { ClassName, EffectLine, Gate, StatLine } from "./parts";
import { FormCapsules } from "./FormCapsules";
import { SetPanel } from "./SetPanel";
import { PetShowBelow } from "../tabs/pet/PetShowBelow";
import {
  colorCss,
  itemNameColorCss,
  qualityColorCss,
  qualityText,
  infoRows,
  requirementText,
  stateColorCss,
  stateLines,
  typeKindLabel,
} from "./format";
import type { PanelColors } from "./format";

export type ItemShowProps = {
  item: Item;
  /** Items release the record came from; rule rows are paired with it (J#28). */
  manifest: Manifest | undefined;
  /** 给了就在顶部画强化形态胶囊，点形态时调用（换到那件道具）；预览不给。 */
  onOpenForm?: (id: string) => void;
};
type Economy = RuleResult<RuleRows["itemEconomyDetails"]>;

/**
 * The 展示 tab: the game's item panel (PANELS 一), with the set panel beside it when the
 * item belongs to a set. Name / type / original description come from the items package and
 * are always there; quality, requirements, attributes, effects, the four states and the set
 * come from the reading-rules package and each says on its own whether it is 未接入, 读取失败
 * or 无记录. The mind-force (心之力) line is character state, not item data: never drawn.
 * The name-hover preview (journal#12) reuses this component.
 */
export function ItemShow({ item, manifest, onOpenForm }: ItemShowProps) {
  const id = Number(item.id);
  const panel = useRuleRow("itemDisplayPanels", id, manifest);
  const economy = useRuleRow("itemEconomyDetails", id, manifest);
  // Global rows (id 1): colours and fixed strings of the panel. Not ready → no colour / "—".
  const colorRow = useRuleRow("panelColors", 1, manifest);
  const stringRow = useRuleRow("panelStrings", 1, manifest);
  const colors = colorRow.status === "ready" ? colorRow.value : undefined;
  const strings = stringRow.status === "ready" ? stringRow.value : undefined;
  const setId = economy.status === "ready" ? economy.value.setId : null;
  return (
    <div className="item-show" data-item-show={item.id}>
      {/* 强化形态胶囊（初始 ☆ ★ …，design-fixes#129）：只在道具详情里画（传了 onOpenForm）；名称悬浮预览不画。 */}
      {onOpenForm && <FormCapsules id={id} manifest={manifest} onOpen={onOpenForm} />}
      <div className="show-panels" data-has-set={setId !== null}>
        <article className="game-panel item-panel" aria-label="道具面板">
          {panel.status === "ready" ? (
            <PanelBody
              item={item}
              row={panel.value}
              economy={economy}
              colors={colors}
              strings={strings}
              manifest={manifest}
            />
          ) : (
            // The panel row is not available: identity and original text still are.
            <>
              <h3 className="game-name">{item.name}</h3>
              <TypeLine item={item} kind={null} />
              <p>
                <Gate result={panel} what="展示面板">
                  {() => null}
                </Gate>
              </p>
              <Description item={item} />
            </>
          )}
        </article>
        {setId !== null && <SetPanel setId={setId} manifest={manifest} />}
      </div>
      <PetShowBelow nativeType={item.placement.nativeType} id={id} manifest={manifest} />
      {/* 「分类状态」不在展示里（2026-12-07 用户定）；分类状态若要出现，只放资料状态等非展示位置。 */}
      {(item.placement.bag === "other" || item.placement.bag === "quests") && (
        <section className="show-below" aria-label="游戏面板不显示的资料">
          {/* 称号书授予不在游戏面板里：其他栏、任务栏放在这里；消耗品栏放在「使用效果」。 */}
          <TitleBookGrants id={id} manifest={manifest} detail />
        </section>
      )}
    </div>
  );
}

function TypeLine({ item, kind }: { item: Item; kind: string | null }) {
  const text = typeKindLabel(item.placement.typeLabel, kind);
  return text ? <p className="show-type">{text}</p> : null;
}

function PanelBody({
  item,
  row,
  economy,
  colors,
  strings,
  manifest,
}: {
  item: Item;
  row: RuleRows["itemDisplayPanels"];
  economy: Economy;
  colors: PanelColors | undefined;
  strings: RuleRows["panelStrings"] | undefined;
  manifest: Manifest | undefined;
}) {
  const { requirements } = row;
  const rows = requirements.rows.flatMap((entry) => {
    const text = requirementText(entry, {
      strings,
      classIds: requirements.classes.state === "required" ? requirements.classes.value : null,
      paragonName: requirements.transcendII.state === "required" ? requirements.transcendII.value : null,
    });
    return text ? [{ slot: entry.slot, text }] : [];
  });
  const info = infoRows(row, strings);
  const infoColor = {
    durability: colors?.rows.durability,
    enhanceMax: colors?.rows.enhanceMax,
    seal: colors?.rows.sealCount,
  };
  const states = stateLines(row.statuses, row.auctionCategory, strings);
  return (
    <>
      <h3 className="game-name" style={{ color: itemNameColorCss(row, colors) }}>
        {item.name}
      </h3>
      <TypeLine item={item} kind={row.kindLabel} />
      <p className="show-quality" style={{ color: qualityColorCss(colors, row.quality) }}>
        {qualityText(row, strings)}
      </p>
      {rows.length + info.length > 0 && (
        // 要求行按槽序，一律用「要求达成」色：静态资料不知道角色是否达成，不画未达成色。
        <ul className="show-requirements" aria-label="使用要求">
          {rows.map(({ slot, text }) => (
            <li
              key={slot}
              className="show-requirement"
              data-requirement-slot={slot}
              style={{ color: colorCss(colors?.requirement.met) }}
            >
              {text.kind === "classes" ? (
                <>
                  {text.before}
                  {text.classIds.map((classId, index) => (
                    <Fragment key={classId}>
                      {index > 0 && "、"}
                      <ClassName classId={classId} manifest={manifest} />
                    </Fragment>
                  ))}
                  {text.after}
                </>
              ) : (
                text.text
              )}
            </li>
          ))}
          {info.map(({ key, text }) => (
            <li
              key={key}
              className="show-info"
              data-info={key}
              style={{ color: colorCss(infoColor[key]) }}
            >
              {text}
            </li>
          ))}
        </ul>
      )}
      <Attributes economy={economy} manifest={manifest} />
      {row.equipmentEffects.length > 0 && (
        <ul className="show-lines show-effects" aria-label="装备特效">
          {row.equipmentEffects.map((effect) => (
            <EffectLine key={effect.slot} effectId={effect.effectId} manifest={manifest} />
          ))}
        </ul>
      )}
      <div className="show-states" aria-label="四状态">
        {states.permissions.length > 0 && (
          <p data-state-line="permissions">
            {states.permissions.map((slot) => (
              <span
                key={slot.key}
                data-state={slot.key}
                style={{ color: stateColorCss(colors, slot.state) }}
              >
                {slot.text}
              </span>
            ))}
          </p>
        )}
        {states.auction && (
          <p data-state-line="auction">
            <span
              data-state="auction"
              style={{ color: stateColorCss(colors, states.auction.state) }}
            >
              {states.auction.text}
            </span>
          </p>
        )}
      </div>
      <Description item={item} />
    </>
  );
}

function Description({ item }: { item: Item }) {
  return item.description.status === "success" ? (
    <p className="original-text show-description" data-description-status="success">
      {/* 原说明常以换行开头；面板已在四状态后空一行，再带一行就成了两行（B18）。 */}
      {item.description.value.trimStart()}
    </p>
  ) : (
    <p className="muted show-description" data-description-status="missing">
      —
    </p>
  );
}

/**
 * Attribute lines from itemEconomyDetails × equipmentStatFormats. An item without attributes
 * (no row, not connected, or an empty list) draws no attribute block at all (#113 第 2 条);
 * only loading and a failed read say something.
 */
function Attributes({
  economy,
  manifest,
}: {
  economy: Economy;
  manifest: Manifest | undefined;
}) {
  if (economy.status === "absent" || economy.status === "unconnected") return null;
  return (
    <Gate result={economy} what="属性">
      {(row) =>
        row.attributes.length > 0 ? (
          <ul className="show-lines show-stats" aria-label="属性">
            {row.attributes.map((attribute) => (
              <StatLine
                key={attribute.slot}
                type={attribute.type}
                value={attribute.value}
                manifest={manifest}
              />
            ))}
          </ul>
        ) : null
      }
    </Gate>
  );
}
