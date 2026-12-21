import { useLayoutEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import type { ChainLayer, ChainNode } from "./quest-display-model";

/**
 * 任务链（评审记录第三十三节）：按层竖排，同一层的任务并排；当前节点深底白字。
 * 相邻两层之间的边画在层与层之间；跨层的边（跳过中间层）从起点节点右侧引出，走右侧的竖线，
 * 回到目标节点右侧，不压在节点上（原型 odfPK／u873xB）。
 * 线只是辅助：每个节点把前后节点的编号写在 `data-from`／`data-to`，关系不靠画面传达。
 */

type Box = { left: number; right: number; top: number; bottom: number };
type Drawn = { key: string; d: string; skip: boolean };

/**
 * Lane spacing, and the first lane's distance from the nodes when the stylesheet gives none. The distance
 * comes from `--chain-lane-gap` (原型 K6A3tH 56, 手机 JVVpk 36); the room the lanes need on the sides of
 * the graph is the stylesheet's too, keyed on `data-lanes`.
 */
const LANE = 10;
const LANE_GAP = 56;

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
      // Lanes start just right of the right-most node, so a narrow phone page keeps them inside.
      const rightMost = Math.max(
        0,
        ...[...nodeEls.current.values()].map((el) => el.getBoundingClientRect().right - base.left),
      );
      const gap = parseFloat(getComputedStyle(root).getPropertyValue("--chain-lane-gap"));
      const laneX = (index: number) => rightMost + (Number.isFinite(gap) ? gap : LANE_GAP) + index * LANE;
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
        const x = laneX(lane++);
        // Out of the source's right side, down the lane, back in at the target's right side.
        const fromY = (from.top + from.bottom) / 2;
        const toY = (to.top + to.bottom) / 2;
        next.push({
          key,
          d: `M${from.right} ${fromY}H${x}V${toY}H${to.right}`,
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
      data-lanes={lanes || undefined}
      style={lanes ? ({ "--chain-lanes": lanes } as CSSProperties) : undefined}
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
          >
            <ul
              data-count={layer.nodes.length}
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
