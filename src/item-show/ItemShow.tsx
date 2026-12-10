import { Fragment } from "react";
import type { Manifest } from "../../contracts/items-v1/types.d.ts";
import type { RuleRows } from "../../contracts/reading-rules-v1/types.d.ts";
import type { Item } from "../item-data";
import { useRuleRow } from "../use-reading-rules";
import type { RuleResult } from "../use-reading-rules";
import { TitleBookGrants } from "../tabs/consume/TitleBookGrants";
import { ClassName, EffectLine, Gate, StatLine } from "./parts";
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
export function ItemShow({ item, manifest }: ItemShowProps) {
  const id = Number(item.id);
  const panel = useRuleRow("itemDisplayPanels", id, manifest);
  const economy = useRuleRow("itemEconomyDetails", id, manifest);
  // Global rows (id 1): colours and fixed strings of the panel. Not ready → no colour / "—".
  const colorRow = useRuleRow("panelColors", 1, manifest);
  const stringRow = useRuleRow("panelStrings", 1, manifest);
  const colors = colorRow.status === "ready" ? colorRow.value : undefined;
  const strings = stringRow.status === "ready" ? stringRow.value : undefined;
  const equipment = item.placement.bag === "equipment";
  const setId = economy.status === "ready" ? economy.value.setId : null;
  return (
    <div className="item-show" data-item-show={item.id}>
      {equipment && (
        // Enhancement series switch: no proven series evidence in the shipped contract yet.
        <p className="show-form-switch" data-form-switch="unconnected">
          强化形态切换：资料未接入
        </p>
      )}
      <div className="show-panels" data-has-set={setId !== null}>
        <article className="game-panel item-panel" aria-label="道具面板">
          {panel.status === "ready" ? (
            <PanelBody
              item={item}
              row={panel.value}
              economy={economy}
              equipment={equipment}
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
      {(item.placement.status === "missing" ||
        item.placement.bag === "other" ||
        item.placement.bag === "quests") && (
        <section className="show-below" aria-label="游戏面板不显示的资料">
          {item.placement.status === "missing" && (
            <p className="muted">道具类型未辨识，只显示基本身份与原说明。</p>
          )}
          {(item.placement.bag === "other" || item.placement.bag === "quests") && (
            // 称号书授予不在游戏面板里：其他栏、任务栏放在这里；消耗品栏放在「使用效果」。
            <TitleBookGrants id={id} manifest={manifest} detail />
          )}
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
  equipment,
  colors,
  strings,
  manifest,
}: {
  item: Item;
  row: RuleRows["itemDisplayPanels"];
  economy: Economy;
  equipment: boolean;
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
      <Attributes economy={economy} equipment={equipment} manifest={manifest} />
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
      {item.description.value}
    </p>
  ) : (
    <p className="muted show-description" data-description-status="missing">
      说明缺失
    </p>
  );
}

/**
 * Attribute lines from itemEconomyDetails × equipmentStatFormats. Only the equipment bag
 * says anything when the row is missing: no row is 无记录, never "no attributes".
 */
function Attributes({
  economy,
  equipment,
  manifest,
}: {
  economy: Economy;
  equipment: boolean;
  manifest: Manifest | undefined;
}) {
  if (economy.status === "absent" && !equipment) return null;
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
