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

export const DEFAULT_QUESTS_ROOT = "/data/quests-v1/";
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
const POINTER_LIMIT = 16384;
/** Parallel shard requests; the browser multiplexes them, this only bounds memory and sockets. */
const CONCURRENCY = 6;

export type QuestsSourceOptions = {
  root: string;
  /** SHA-256 of the contract files this build ships; the package must carry the same. */
  contractSha256: string;
  fetcher?: typeof fetch;
};

const hash = async (bytes: Uint8Array<ArrayBuffer>) =>
  [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");

function documentJson(bytes: Uint8Array, label: string): unknown {
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    return fail("document", `${label}不是有效的 UTF-8 JSON，未展示该资料包。`);
  }
}

function dataBase(root: string): URL {
  try {
    const base = new URL(
      root.endsWith("/") ? root : `${root}/`,
      globalThis.location?.href,
    );
    if (
      !["http:", "https:"].includes(base.protocol) ||
      base.search ||
      base.hash ||
      base.username ||
      base.password
    )
      throw new Error("Invalid data root");
    return base;
  } catch {
    return fail("configuration", "任务资料地址配置无效，资料未接入。");
  }
}

async function fetchBytes(
  fetcher: typeof fetch,
  url: URL,
  label: string,
  limit: number,
  cache: RequestCache,
): Promise<Uint8Array<ArrayBuffer>> {
  let response: Response;
  try {
    response = await fetcher(url, {
      credentials: "omit",
      redirect: "error",
      cache,
    });
  } catch {
    return fail("request", `${label}请求失败，请检查网络后重试。`);
  }
  if (!response.ok)
    return fail(
      "request",
      `${label}请求失败（HTTP ${response.status}），请重试。`,
    );
  const reader = response.body?.getReader();
  if (!reader) return fail("request", `${label}响应为空，请重试。`);
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > limit) {
        await reader.cancel();
        return fail("integrity", `${label}字节长度不符，未展示该资料。`);
      }
      chunks.push(value);
    }
  } catch (error) {
    if (error instanceof QuestsLoadError) throw error;
    return fail("request", `${label}读取中断，请重试。`);
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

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
      POINTER_LIMIT,
      "no-cache",
    );
  } catch (error) {
    if (!unreachable) throw error;
    pointerBytes = await fetchBytes(
      fetcher,
      new URL("current.json", base),
      "任务资料入口",
      POINTER_LIMIT,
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
  const manifestBytes = await fetchBytes(
    fetcher,
    new URL(pointer.manifest.path, base),
    "任务资料清单",
    pointer.manifest.bytes,
    "force-cache",
  );
  if (
    manifestBytes.byteLength !== pointer.manifest.bytes ||
    (await hash(manifestBytes)) !== pointer.manifest.sha256
  )
    return fail("integrity", "任务资料清单内容校验失败，未展示该资料包。");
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
    (await hash(new TextEncoder().encode(versionInput(manifest)) as Uint8Array<ArrayBuffer>)) !==
      pointer.dataVersion
  )
    return fail("version", "任务资料版本身份不一致，未展示该资料包。");

  const page = async <K extends QuestsName>(name: K, ordinal: number) => {
    const part = manifest.collections.find((c) => c.name === name)?.parts[ordinal];
    if (!part) throw new RangeError(`no such quests page: ${name}/${ordinal}`);
    const bytes = await fetchBytes(
      fetcher,
      new URL(part.path, versionBase),
      "任务资料分片",
      part.bytes,
      "force-cache",
    );
    if (bytes.byteLength !== part.bytes || (await hash(bytes)) !== part.sha256)
      return fail("integrity", "任务资料分片校验失败，未展示该资料。");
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
