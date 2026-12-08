/**
 * 可注入、可复现的随机源。
 *
 * `Rng` 就是一个返回 [0, 1) 的函数，引擎只依赖这个形状：测试可以直接传脚本化的函数，
 * 页面用 `createRng(seed)` 得到固定种子的序列，没有种子时用 `randomSeed()` 取一个新种子
 * （并把它写进结果，方便复现）。
 */

export type Rng = () => number;
export type Seed = number | string;

/** 32 位 FNV-1a。种子一律先转成字符串再散列，所以 `1` 与 `"1"` 等价。 */
function hashSeed(seed: Seed): number {
  const text = String(seed);
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** splitmix32：把一个 32 位散列展开成 xoshiro 需要的四个状态字。 */
function splitmix32(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a = (a + 0x9e3779b9) | 0;
    let t = a ^ (a >>> 16);
    t = Math.imul(t, 0x21f0aaad);
    t ^= t >>> 15;
    t = Math.imul(t, 0x735a2d97);
    t ^= t >>> 15;
    return t >>> 0;
  };
}

function rotl(x: number, k: number): number {
  return (x << k) | (x >>> (32 - k));
}

/**
 * 固定种子的伪随机序列（xoshiro128**）。同一种子得到同一序列；精度 32 位，
 * 对本项目的百分比概率（最细到 0.1%）足够。不是密码学随机。
 */
export function createRng(seed: Seed): Rng {
  const next = splitmix32(hashSeed(seed));
  let s0 = next();
  let s1 = next();
  let s2 = next();
  let s3 = next();
  if ((s0 | s1 | s2 | s3) === 0) s0 = 1; // 全零是 xoshiro 的不动点

  return () => {
    const result = Math.imul(rotl(Math.imul(s1, 5), 7), 9) >>> 0;
    const t = s1 << 9;
    s2 ^= s0;
    s3 ^= s1;
    s1 ^= s2;
    s0 ^= s3;
    s2 ^= t;
    s3 = rotl(s3, 11);
    return result / 4294967296;
  };
}

/** 没有指定种子时用：取一个新的、可记录的种子（32 位无符号整数）。 */
export function randomSeed(): number {
  return globalThis.crypto.getRandomValues(new Uint32Array(1))[0]!;
}
