/**
 * 理论平均：把「阶梯」当成吸收马尔可夫链，直接解出走到终点时每一阶的期望尝试次数，
 * 不靠随机抽样（试算页「理论平均」「各阶平均尝试次数」，评审第八、九节）。
 *
 * 位置 p 的一次尝试：以有效概率 c 进 p+1（到 `stages.length` 即完成），否则按 `onFail` 走：
 * 留在本阶、降到某阶、从起点重来，都是转移；「损坏」会让本轮在没完成时结束，这时没有
 * 「走到终点」的平均，返回 null，界面写「—」。成功率为 0 的阶同理（永远到不了）。
 */
import { effectiveChance } from "./engine.ts";
import type { SimConfig } from "./engine.ts";

export interface TheoreticalAverage {
  /** 每一阶的平均尝试次数（与 `config.stages` 同序）。 */
  attemptsPerStage: number[];
  attempts: number;
  ely: number;
  /** 材料键 → 平均用量。 */
  materials: Record<string, number>;
}

/** 高斯消元解 A x = b；奇异（或接近奇异）返回 null。A、b 会被改写。 */
function solve(a: number[][], b: number[]): number[] | null {
  const n = b.length;
  for (let col = 0; col < n; col += 1) {
    let pivot = col;
    for (let row = col + 1; row < n; row += 1) {
      if (Math.abs(a[row]![col]!) > Math.abs(a[pivot]![col]!)) pivot = row;
    }
    if (Math.abs(a[pivot]![col]!) < 1e-12) return null;
    [a[col], a[pivot]] = [a[pivot]!, a[col]!];
    [b[col], b[pivot]] = [b[pivot]!, b[col]!];
    for (let row = col + 1; row < n; row += 1) {
      const factor = a[row]![col]! / a[col]![col]!;
      if (factor === 0) continue;
      for (let k = col; k < n; k += 1) a[row]![k]! -= factor * a[col]![k]!;
      b[row]! -= factor * b[col]!;
    }
  }
  const x = new Array<number>(n).fill(0);
  for (let row = n - 1; row >= 0; row -= 1) {
    let sum = b[row]!;
    for (let k = row + 1; k < n; k += 1) sum -= a[row]![k]! * x[k]!;
    x[row] = sum / a[row]![row]!;
  }
  return x;
}

export function theoreticalAverage(config: SimConfig): TheoreticalAverage | null {
  const n = config.stages.length;
  if (n < 1) return null;
  const start = config.startAt ?? 0;
  // 期望访问次数 v 满足 v = e_start + Pᵀ v（P 是只含「留在链内」的转移），即 (I − Pᵀ) v = e_start。
  const a: number[][] = Array.from({ length: n }, (_, row) =>
    Array.from({ length: n }, (_, col) => (row === col ? 1 : 0)),
  );
  const b = new Array<number>(n).fill(0);
  b[start] = 1;
  for (let p = 0; p < n; p += 1) {
    const stage = config.stages[p]!;
    const c = effectiveChance(stage.chance, config.bonus ?? 0);
    if (c <= 0) return null;
    if (p + 1 < n) a[p + 1]![p]! -= c;
    const fail = 1 - c;
    if (fail <= 0) continue;
    switch (stage.onFail.kind) {
      case "stay":
        a[p]![p]! -= fail;
        break;
      case "fallback":
        a[stage.onFail.to]![p]! -= fail;
        break;
      case "restart":
        a[start]![p]! -= fail;
        break;
      case "destroy":
        return null;
    }
  }
  const visits = solve(a, b);
  if (!visits || visits.some((value) => !Number.isFinite(value) || value < 0)) return null;
  const materials: Record<string, number> = {};
  let ely = 0;
  config.stages.forEach((stage, p) => {
    ely += visits[p]! * (stage.ely ?? 0);
    for (const [key, quantity] of Object.entries(stage.materials ?? {})) {
      materials[key] = (materials[key] ?? 0) + visits[p]! * quantity;
    }
  });
  return {
    attemptsPerStage: visits,
    attempts: visits.reduce((sum, value) => sum + value, 0),
    ely,
    materials,
  };
}
