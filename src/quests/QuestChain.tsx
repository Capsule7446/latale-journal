import { useLayoutEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import type { ChainLayer, ChainNode } from "./quest-display-model";

/**
 * 任务链（评审记录第三十三节）：按层竖排，同一层的任务并排；当前节点深底白字。
 * 相邻两层之间的边画在层与层之间；跨层的边（跳过中间层）走右侧的竖线，不压在节点上。
 * 线只是辅助：每个节点把前后节点的编号写在 `data-from`／`data-to`，关系不靠画面传达。
 */

type Box = { left: number; right: number; top: number; bottom: number };
type Drawn = { key: string; d: string; skip: boolean };

/** Lane spacing and the width the right-hand lanes take from the node area. */
const LANE = 10;
const LANE_PAD = 14;

export function QuestChain({
  layers,
  renderName,
}: {
  layers: ChainLayer[];
  /** The node's name: a link when it can be opened, plain text otherwise. */
  renderName: (node: ChainNode) => ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const nodeEls = useRef(new Map<number, HTMLElement>());
  const layerEls = useRef(new Map<number, HTMLElement>());
  const [drawn, setDrawn] = useState<Drawn[]>([]);

  const layerOf = useMemo(() => {
    const map = new Map<number, number>();
    for (const layer of layers) for (const node of layer.nodes) map.set(node.id, layer.layer);
    return map;
  }, [layers]);
  const edges = useMemo(
    () =>
      layers.flatMap((layer) =>
        layer.nodes.flatMap((node) =>
          node.to
            .filter((to) => layerOf.has(to))
            .map((to) => ({ from: node.id, to, span: layerOf.get(to)! - layer.layer })),
        ),
      ),
    [layers, layerOf],
  );
  // Each skipping edge gets its own lane on the right, in reading order.
  const skipping = edges.filter((edge) => edge.span > 1);
  const lanes = skipping.length;
  const shape = edges.map((edge) => `${edge.from}>${edge.to}`).join(",");

  useLayoutEffect(() => {
    const root = box.current;
    if (!root) return;
    const measure = () => {
      const base = root.getBoundingClientRect();
      const rect = (el: HTMLElement | undefined): Box | null => {
        if (!el) return null;
        const at = el.getBoundingClientRect();
        return {
          left: at.left - base.left,
          right: at.right - base.left,
          top: at.top - base.top,
          bottom: at.bottom - base.top,
        };
      };
      const laneX = (index: number) => base.width - lanes * LANE - LANE_PAD + LANE_PAD / 2 + index * LANE;
      const next: Drawn[] = [];
      let lane = 0;
      for (const edge of edges) {
        const from = rect(nodeEls.current.get(edge.from));
        const to = rect(nodeEls.current.get(edge.to));
        if (!from || !to) continue;
        const fromX = (from.left + from.right) / 2;
        const toX = (to.left + to.right) / 2;
        const key = `${edge.from}-${edge.to}`;
        if (edge.span <= 1) {
          next.push({ key, d: `M${fromX} ${from.bottom}L${toX} ${to.top}`, skip: false });
          continue;
        }
        const below = rect(layerEls.current.get(layerOf.get(edge.from)!));
        const above = rect(layerEls.current.get(layerOf.get(edge.to)!));
        if (!below || !above) continue;
        const x = laneX(lane++);
        // Down into the gap under the source layer, over to the lane, down the lane, back over
        // in the gap above the target layer, then onto the target.
        // (The layers are 28px apart, so 12px clears both neighbours.)
        const gapDown = below.bottom + 12;
        const gapUp = above.top - 12;
        next.push({
          key,
          d: `M${fromX} ${from.bottom}V${gapDown}H${x}V${gapUp}H${toX}V${to.top}`,
          skip: true,
        });
      }
      setDrawn(next);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    return () => observer.disconnect();
  }, [shape, lanes, edges, layerOf]);

  return (
    <div
      ref={box}
      className="quest-chain-graph"
      style={{ paddingRight: lanes ? lanes * LANE + LANE_PAD : 0 }}
    >
      <svg className="quest-chain-edges" aria-hidden="true" focusable="false">
        <defs>
          <marker
            id="quest-chain-arrow"
            viewBox="0 0 8 8"
            refX="7"
            refY="4"
            markerWidth="7"
            markerHeight="7"
            orient="auto"
          >
            <path d="M0 0L8 4L0 8z" className="quest-chain-arrow" />
          </marker>
        </defs>
        {drawn.map((edge) => (
          <path
            key={edge.key}
            d={edge.d}
            data-edge={edge.key}
            data-skip={edge.skip ? "true" : undefined}
            className="quest-chain-edge"
            markerEnd="url(#quest-chain-arrow)"
          />
        ))}
      </svg>
      <ol className="quest-chain-layers">
        {layers.map((layer) => (
          <li
            key={layer.layer}
            className="quest-chain-layer"
            data-layer={layer.layer}
            ref={(el) => {
              if (el) layerEls.current.set(layer.layer, el);
              else layerEls.current.delete(layer.layer);
            }}
          >
            <ul
              style={{
                // Branches sit side by side; a very wide layer wraps instead of squeezing.
                gridTemplateColumns:
                  layer.nodes.length <= 3
                    ? `repeat(${layer.nodes.length}, minmax(0, 1fr))`
                    : "repeat(auto-fill, minmax(112px, 1fr))",
              }}
            >
              {layer.nodes.map((node) => (
                <li
                  key={node.id}
                  ref={(el) => {
                    if (el) nodeEls.current.set(node.id, el);
                    else nodeEls.current.delete(node.id);
                  }}
                  className={`quest-chain-node${node.current ? " is-current" : ""}`}
                  data-quest-id={node.id}
                  data-from={node.from.join(",") || undefined}
                  data-to={node.to.join(",") || undefined}
                  data-chain-current={node.current ? "true" : undefined}
                  aria-current={node.current ? "step" : undefined}
                >
                  {renderName(node)}
                  <small>#{node.id}</small>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
    </div>
  );
}
