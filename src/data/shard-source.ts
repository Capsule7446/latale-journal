/**
 * 三个分片资料包（reading-rules、quests、icons）共用的资料源：按需打开一次，已打开的读取器、
 * 每个分片、每个集合的全部行都留在内存里（标签页离线重开时读这些），失败的一律忘掉，重试再读。
 * 打开、分片校验、错误类与文案都归各包的 `open`，这里只管缓存、并发和按键查找。
 */

/** 同时请求的分片数：浏览器会复用连接，这里只限内存和连接数。 */
export const SHARD_CONCURRENCY = 6;

/** 清单里一个分片登记的键范围（含两端）。 */
export type ShardRange<Key> = { first: Key; last: Key };

/** 各包打开后的读取器：已校验的清单，加上按序号读一个已校验分片。 */
export type ShardReader<Manifest, Rows> = {
  manifest: Manifest;
  page<K extends keyof Rows>(name: K, ordinal: number): Promise<Rows[K][]>;
};

/**
 * 各包怎么从清单找到分片、怎么比较键。键可以是数字编号，也可以是 `{resourceId, index}`、
 * `{styleId, slot}` 这类多元键：只要 `compare` 给出与清单分片顺序一致的全序。
 */
export type ShardLayout<Manifest, Rows, Keys extends { [K in keyof Rows]: unknown }> = {
  /** 一个集合的分片，按序号排列；清单里没有这个集合返回 `undefined`（当作没有分片）。 */
  parts<K extends keyof Rows>(manifest: Manifest, name: K): readonly ShardRange<Keys[K]>[] | undefined;
  /** 键的全序：负数、0、正数，与 `Array.prototype.sort` 的比较函数相同。 */
  compare<K extends keyof Rows>(name: K, a: Keys[K], b: Keys[K]): number;
  /** 一行的键。 */
  rowKey<K extends keyof Rows>(name: K, row: Rows[K]): Keys[K];
};

export function createShardSource<
  Manifest,
  Rows,
  Keys extends { [K in keyof Rows]: unknown },
  Reader extends ShardReader<Manifest, Rows> = ShardReader<Manifest, Rows>,
>(open: () => Promise<Reader>, layout: ShardLayout<Manifest, Rows, Keys>) {
  let opened: Promise<Reader> | undefined;
  const pages = new Map<string, Promise<unknown[]>>();
  const collections = new Map<keyof Rows, Promise<unknown[]>>();
  const reader = () =>
    (opened ??= open().catch((error) => {
      opened = undefined;
      throw error;
    }));
  // 缓存同步写入：同一分片同时被要多次，也只发一次请求。
  const page = <K extends keyof Rows>(name: K, ordinal: number) => {
    const key = `${String(name)}/${ordinal}`;
    let rows = pages.get(key);
    if (!rows) {
      rows = reader()
        .then((r) => r.page(name, ordinal))
        .catch((error) => {
          pages.delete(key);
          throw error;
        });
      pages.set(key, rows);
    }
    return rows as Promise<Rows[K][]>;
  };
  /**
   * 一个集合的全部行（按分片顺序），一次读几个分片。清单里没有这个集合或它没有分片就是空数组。
   * 整个集合的结果也留在内存里；失败忘掉，重试再读。
   */
  const all = <K extends keyof Rows>(name: K) => {
    let rows = collections.get(name);
    if (!rows) {
      rows = (async () => {
        const { manifest } = await reader();
        const count = layout.parts(manifest, name)?.length ?? 0;
        const loaded: unknown[][] = new Array(count);
        let next = 0;
        const worker = async () => {
          while (next < count) {
            const ordinal = next++;
            loaded[ordinal] = await page(name, ordinal);
          }
        };
        await Promise.all(
          Array.from({ length: Math.min(SHARD_CONCURRENCY, count) }, worker),
        );
        return loaded.flat();
      })().catch((error) => {
        collections.delete(name);
        throw error;
      });
      collections.set(name, rows);
    }
    return rows as Promise<Rows[K][]>;
  };
  /**
   * 按键找一行：只读清单范围含这个键的那个分片。`undefined` 表示资料包里没有这一行
   * （不是读取失败——失败会抛出）。
   */
  const find = async <K extends keyof Rows>(name: K, key: Keys[K]) => {
    const { manifest } = await reader();
    const parts = layout.parts(manifest, name) ?? [];
    const ordinal = parts.findIndex(
      (part) =>
        layout.compare(name, part.first, key) <= 0 &&
        layout.compare(name, key, part.last) <= 0,
    );
    if (ordinal < 0) return undefined;
    return (await page(name, ordinal)).find(
      (row) => layout.compare(name, layout.rowKey(name, row), key) === 0,
    );
  };
  return { reader, page, all, find };
}

/** 以数字 `id` 为键、行上带 `id` 的集合（reading-rules、quests 都是）用这两个。 */
export const compareIds = (_name: unknown, a: number, b: number) => a - b;
export const rowId = (_name: unknown, row: unknown) => (row as { id: number }).id;
