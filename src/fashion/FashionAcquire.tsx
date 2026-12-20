import type { Manifest } from "../../contracts/items-v1/types.d.ts";
import { refView } from "../beauty";
import { Loading, Retry } from "../components";
import { formatEly } from "../tabs/shared/format";
import { formatShare } from "./chance";
import type { AcquireRow, Entry } from "./categories";
import { METHOD } from "./categories";
import type { ExchangeRow } from "./exchange";
import { ItemRefText, orDash } from "./FashionDialog";
import { useAcquisition } from "./use-fashion";

type NameOf = (id: number) => string | null;

/**
 * 名片的获取方式表：方式｜道具｜数量｜概率｜焕新值（暂时激活行带抽到本款的占比，焕新值按每张券）。
 * 不适用的格子留空，查不到的焕新值写「—」。手机只剩道具一列，方式和数量并进道具名。
 */
function AcquireTable({
  rows,
  nameOf,
  renewal,
}: {
  rows: AcquireRow[];
  nameOf: NameOf;
  renewal: Map<number, number> | undefined;
}) {
  return (
    <section className="modal-card">
    <table className="fashion-table fashion-acquire" data-testid="fashion-acquire">
      <thead>
        <tr>
          <th scope="col" className="fashion-col-method">方式</th>
          <th scope="col">道具</th>
          <th scope="col" className="fashion-col-count">数量</th>
          <th scope="col" className="fashion-col-chance">概率</th>
          <th scope="col" className="fashion-col-renewal">焕新值</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.key}>
            <td className="fashion-col-method">{row.method}</td>
            <td>
              <small className="fashion-method-inline">{row.method}</small>
              <ItemRefText
                view={refView(row.item, nameOf)}
                suffix={
                  <span className="fashion-count-inline"> ×{row.count ?? "—"}</span>
                }
              />
            </td>
            <td className="fashion-col-count">{row.count ?? "—"}</td>
            <td className="fashion-col-chance">
              {row.share ? formatShare(row.share.numerator, row.share.denominator) : ""}
            </td>
            <td className="fashion-col-renewal">
              {row.item?.id != null ? orDash(renewal?.get(row.item.id)) : "—"}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
    </section>
  );
}

/** 激活道具：激活（永久激活）、活动道具、附加道具各自一块——小标题加一行「图标、道具链接、×数量」，不画表头。 */
const ACTIVATE_TITLE: Record<string, string> = { [METHOD.activation]: "激活" };

function ActivateBlocks({ rows, nameOf }: { rows: AcquireRow[]; nameOf: NameOf }) {
  return (
    <>
      {rows.map((row) => (
        <section key={row.key} className="modal-card" aria-label={ACTIVATE_TITLE[row.method] ?? row.method}>
          <h3 className="fashion-section">{ACTIVATE_TITLE[row.method] ?? row.method}</h3>
          <div className="fashion-activate" data-testid="fashion-activate">
            <ItemRefText view={refView(row.item, nameOf)} />
            {row.count !== null && <span className="fashion-activate-count">×{row.count}</span>}
          </div>
        </section>
      ))}
    </>
  );
}

function Cost({ row, nameOf }: { row: ExchangeRow; nameOf: NameOf }) {
  if (!row.costs.length && !row.ely.length) return <span className="muted">—</span>;
  return (
    <ul className="fashion-cost">
      {row.costs.map((cost) => (
        <li key={cost.key}>
          <ItemRefText view={refView(cost.item, nameOf)} suffix={` ×${cost.count}`} />
        </li>
      ))}
      {row.ely.map((value) => (
        <li key={`ely-${value}`}>{formatEly(value)}</li>
      ))}
    </ul>
  );
}

/**
 * 兑换：NPC｜地图｜坐标｜材料（道具×数量）。地图名对不上、大图坐标算不出的写「—」。
 * 本款有几件道具（激活、活动、附加）可能被兑换时，才多一列「获得」说明每行换到哪一件。
 */
function ExchangeTable({
  rows,
  nameOf,
  showGain,
}: {
  rows: ExchangeRow[];
  nameOf: NameOf;
  showGain: boolean;
}) {
  return (
    <table className="fashion-table fashion-exchange" data-testid="fashion-exchange">
      <thead>
        <tr>
          {showGain && <th scope="col">获得</th>}
          <th scope="col">NPC</th>
          <th scope="col">地图</th>
          <th scope="col">坐标</th>
          <th scope="col">材料</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.key}>
            {showGain && (
              <td data-label="获得">
                <ItemRefText view={refView(row.gain, nameOf)} />
              </td>
            )}
            <td data-label="NPC">{row.npc.name ?? `NPC #${row.npc.id}`}</td>
            <td data-label="地图">{row.map ?? "—"}</td>
            <td data-label="坐标">
              {row.coordinate ? `(${row.coordinate.x}, ${row.coordinate.y})` : "—"}
            </td>
            <td data-label="材料">
              <Cost row={row} nameOf={nameOf} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** 兑换和副本两节：资料里没有的那一节整块不画。 */
function Sources({ manifest, items, nameOf }: { manifest: Manifest | undefined; items: number[]; nameOf: NameOf }) {
  const result = useAcquisition(manifest, items);
  if (result.status === "loading") return <Loading />;
  if (result.status === "error")
    return (
      <div role="alert" className="fashion-error">
        <p>{result.error}</p>
        <Retry onClick={result.retry} />
      </div>
    );
  if (result.status !== "ready") return null;
  const { exchange, dungeons } = result.value;
  return (
    <>
      {exchange.length > 0 && (
        <section className="modal-card" aria-labelledby="fashion-exchange-title">
          <h3 className="fashion-section" id="fashion-exchange-title">兑换</h3>
          <ExchangeTable rows={exchange} nameOf={nameOf} showGain={items.length > 1} />
        </section>
      )}
      {dungeons.length > 0 && (
        <section className="modal-card" aria-labelledby="fashion-dungeon-title">
          <h3 className="fashion-section" id="fashion-dungeon-title">副本</h3>
          <table className="fashion-table fashion-dungeon" data-testid="fashion-dungeon">
            <thead>
              <tr>
                <th scope="col">副本</th>
                <th scope="col">方式</th>
                <th scope="col" className="fashion-col-chance">概率</th>
              </tr>
            </thead>
            <tbody>
              {dungeons.map((row) => (
                <tr key={row.dungeonId}>
                  <td data-label="副本">{row.name ?? `副本 #${row.dungeonId}`}</td>
                  <td data-label="方式">{row.method === "flipCard" ? "翻牌" : "—"}</td>
                  <td data-label="概率" className="fashion-col-chance">—</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </>
  );
}

/**
 * 「获取方式」标签：名片是券表（按券计，不查来源）；其余是本款的激活道具，加上兑换、副本两节。
 */
export function AcquireTab({
  entry,
  manifest,
  nameOf,
  renewal,
}: {
  entry: Entry;
  manifest: Manifest | undefined;
  nameOf: NameOf;
  renewal: Map<number, number> | undefined;
}) {
  return (
    <>
      {entry.kind === "card" ? (
        <AcquireTable rows={entry.acquire} nameOf={nameOf} renewal={renewal} />
      ) : (
        <ActivateBlocks rows={entry.acquire} nameOf={nameOf} />
      )}
      {entry.sourceItems.length > 0 && (
        <Sources manifest={manifest} items={entry.sourceItems} nameOf={nameOf} />
      )}
    </>
  );
}
