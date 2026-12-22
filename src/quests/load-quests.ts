import {
  assertChunk,
  assertManifest,
  assertPointer,
  versionInput,
} from "../../contracts/quests-v1/validate.mjs";
import type {
  CollectionRows,
  Manifest,
  Pointer,
} from "../../contracts/quests-v1/types.d.ts";

import { dataRoot, readBytes, readImmutable, sha256Hex, utf8Json } from "../data/verified-fetch.ts";

export type QuestsName = keyof CollectionRows;
export type QuestsLoadErrorCode =
  | "configuration"
  | "request"
  | "document"
  | "integrity"
  | "contract"
  | "version";

export class QuestsLoadError extends Error {
  readonly code: QuestsLoadErrorCode;
  constructor(code: QuestsLoadErrorCode, message: string) {
    super(message);
    this.name = "QuestsLoadError";
    this.code = code;
  }
}

const fail = (code: QuestsLoadErrorCode, message: string): never => {
  throw new QuestsLoadError(code, message);
};
const SHA256 = /^[a-f0-9]{64}$/;
/** Parallel shard requests; the browser multiplexes them, this only bounds memory and sockets. */
const CONCURRENCY = 6;

export type QuestsSourceOptions = {
  root: string;
  /** SHA-256 of the contract files this build ships; the package must carry the same. */
  contractSha256: string;
  fetcher?: typeof fetch;
};

function documentJson(bytes: Uint8Array, label: string): unknown {
  try {
    return utf8Json(bytes);
  } catch {
    return fail("document", `${label}不是有效的 UTF-8 JSON，未展示该资料包。`);
  }
}

function dataBase(root: string): URL {
  return dataRoot(root) ?? fail("configuration", "任务资料地址配置无效，资料未接入。");
}

const fetchBytes = (
  fetcher: typeof fetch,
  url: URL,
  label: string,
  limit: number | undefined,
  cache: RequestCache,
) =>
  readBytes(url, {
    fetcher,
    label,
    cache,
    fail,
    tooLong: "未展示该资料。",
    expectedBytes: limit,
  });

export type QuestsReader = {
  manifest: Manifest;
  page<K extends QuestsName>(name: K, ordinal: number): Promise<CollectionRows[K][]>;
};

/**
 * Opens one immutable quests-v1 version: pointer → manifest → identity checks. It rejects before
 * any collection page is requested when the manifest, its version identity or its contract differ,
 * so a package from another version or contract is never shown, not even partly.
 */
export async function openQuestsRelease({
  root,
  contractSha256,
  fetcher = fetch,
}: QuestsSourceOptions): Promise<QuestsReader> {
  if (!SHA256.test(contractSha256))
    return fail("configuration", "任务资料契约身份未配置，资料未接入。");
  const base = dataBase(root);
  // The pointer is the only mutable file. A network failure may reuse the last copy the browser
  // stored; a bad or missing answer never does. Versioned files are immutable and hash-checked.
  let unreachable = false;
  const probe: typeof fetch = async (input, init) => {
    try {
      return await fetcher(input, init);
    } catch (error) {
      unreachable = true;
      throw error;
    }
  };
  let pointerBytes: Uint8Array<ArrayBuffer>;
  try {
    pointerBytes = await fetchBytes(
      probe,
      new URL("current.json", base),
      "任务资料入口",
      undefined,
      "no-cache",
    );
  } catch (error) {
    if (!unreachable) throw error;
    pointerBytes = await fetchBytes(
      fetcher,
      new URL("current.json", base),
      "任务资料入口",
      undefined,
      "force-cache",
    );
  }
  let pointer: Pointer;
  try {
    pointer = assertPointer(documentJson(pointerBytes, "任务资料入口"));
  } catch (error) {
    if (error instanceof QuestsLoadError) throw error;
    return fail("document", "任务资料入口不符合 quests-v1 格式，未展示该资料包。");
  }
  const versionBase = new URL(`versions/${pointer.dataVersion}/`, base);
  // 不可变文件的坏副本由 `readImmutable` 绕过浏览器缓存重读一次。
  const manifestBytes = await readImmutable(async (cache) => {
    const bytes = await fetchBytes(
      fetcher,
      new URL(pointer.manifest.path, base),
      "任务资料清单",
      pointer.manifest.bytes,
      cache,
    );
    if (
      bytes.byteLength !== pointer.manifest.bytes ||
      (await sha256Hex(bytes)) !== pointer.manifest.sha256
    )
      return fail("integrity", "任务资料清单内容校验失败，未展示该资料包。");
    return bytes;
  });
  const raw = documentJson(manifestBytes, "任务资料清单");
  // A manifest from another contract is reported as such even if its structure is also unknown.
  const declared = (raw as { contractSha256?: unknown } | null)?.contractSha256;
  if (typeof declared === "string" && declared !== contractSha256)
    return fail("contract", "任务资料契约身份不受此应用信任，未展示该资料包。");
  let manifest: Manifest;
  try {
    manifest = assertManifest(raw);
  } catch {
    return fail("document", "任务资料清单不符合 quests-v1 格式，未展示该资料包。");
  }
  if (
    manifest.contractSha256 !== contractSha256 ||
    manifest.dataVersion !== pointer.dataVersion ||
    (await sha256Hex(new TextEncoder().encode(versionInput(manifest)) as Uint8Array<ArrayBuffer>)) !==
      pointer.dataVersion
  )
    return fail("version", "任务资料版本身份不一致，未展示该资料包。");

  const page = async <K extends QuestsName>(name: K, ordinal: number) => {
    const part = manifest.collections.find((c) => c.name === name)?.parts[ordinal];
    if (!part) throw new RangeError(`no such quests page: ${name}/${ordinal}`);
    const bytes = await readImmutable(async (cache) => {
      const read = await fetchBytes(
        fetcher,
        new URL(part.path, versionBase),
        "任务资料分片",
        part.bytes,
        cache,
      );
      if (read.byteLength !== part.bytes || (await sha256Hex(read)) !== part.sha256)
        return fail("integrity", "任务资料分片校验失败，未展示该资料。");
      return read;
    });
    try {
      return assertChunk(name, documentJson(bytes, "任务资料分片"), part).rows;
    } catch (error) {
      if (error instanceof QuestsLoadError) throw error;
      return fail("document", "任务资料分片不符合 quests-v1 格式，未展示该资料。");
    }
  };
  return { manifest, page };
}

/**
 * One source per data root. Opens lazily, keeps the opened reader and every page in memory
 * (a list reopened offline reads these), and forgets failures so retry works.
 */
export function createQuestsSource(options: QuestsSourceOptions) {
  let opened: Promise<QuestsReader> | undefined;
  const pages = new Map<string, Promise<unknown[]>>();
  const collections = new Map<string, Promise<unknown[]>>();
  const reader = () =>
    (opened ??= openQuestsRelease(options).catch((error) => {
      opened = undefined;
      throw error;
    }));
  const page = async <K extends QuestsName>(name: K, ordinal: number) => {
    const key = `${name}/${ordinal}`;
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
    return rows as Promise<CollectionRows[K][]>;
  };
  /** Every row of a collection in id order, read a few shards at a time. */
  const all = <K extends QuestsName>(name: K) => {
    let rows = collections.get(name);
    if (!rows) {
      rows = (async () => {
        const { manifest } = await reader();
        const count = manifest.collections.find((c) => c.name === name)?.parts.length ?? 0;
        const loaded: unknown[][] = new Array(count);
        let next = 0;
        const worker = async () => {
          while (next < count) {
            const ordinal = next++;
            loaded[ordinal] = await page(name, ordinal);
          }
        };
        await Promise.all(
          Array.from({ length: Math.min(CONCURRENCY, count) }, worker),
        );
        return loaded.flat();
      })().catch((error) => {
        collections.delete(name);
        throw error;
      });
      collections.set(name, rows);
    }
    return rows as Promise<CollectionRows[K][]>;
  };
  /**
   * One row by id: finds the shard whose manifest range holds it and reads only that shard.
   * `undefined` means the package has no such row (not that the read failed — that throws).
   */
  const find = async <K extends QuestsName>(name: K, id: number) => {
    const { manifest } = await reader();
    const parts = manifest.collections.find((c) => c.name === name)?.parts ?? [];
    const ordinal = parts.findIndex((part) => id >= part.first && id <= part.last);
    if (ordinal < 0) return undefined;
    return (await page(name, ordinal)).find((row) => row.id === id);
  };
  return { reader, page, all, find };
}
export type QuestsSource = ReturnType<typeof createQuestsSource>;
