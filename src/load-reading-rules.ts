import { openRules } from "../contracts/reading-rules-v1/read.mjs";
import type {
  RuleManifest,
  RuleRows,
} from "../contracts/reading-rules-v1/types.d.ts";
import { dataRoot, readBytes, readImmutable, sha256Hex, utf8Json } from "./data/verified-fetch.ts";

export type RuleName = keyof RuleRows;
export type RulesLoadErrorCode =
  | "configuration"
  | "request"
  | "document"
  | "integrity"
  | "contract"
  | "version";

export class RulesLoadError extends Error {
  readonly code: RulesLoadErrorCode;
  constructor(code: RulesLoadErrorCode, message: string) {
    super(message);
    this.name = "RulesLoadError";
    this.code = code;
  }
}

const fail = (code: RulesLoadErrorCode, message: string): never => {
  throw new RulesLoadError(code, message);
};
const SHA256 = /^[a-f0-9]{64}$/;
/** 同时请求的分片数（与 `quests/load-quests.ts` 相同）：浏览器会复用连接，这里只限内存和连接数。 */
const CONCURRENCY = 6;

export type RulesReader = {
  manifest: RuleManifest;
  page<K extends RuleName>(name: K, ordinal: number): Promise<RuleRows[K][]>;
  find<K extends RuleName>(
    name: K,
    id: number,
  ): Promise<RuleRows[K] | undefined>;
};

export type RulesSourceOptions = {
  root: string;
  /** SHA-256 of the contract files this build ships; the package must carry the same. */
  contractSha256: string;
  /**
   * Pairing with the items package (see `rulesMatchItems`). Runs on the verified
   * manifest before any collection page is requested, so no mixed data is ever read.
   */
  sameRelease?: (manifest: RuleManifest) => boolean;
  fetcher?: typeof fetch;
};

type Pointer = {
  formatVersion: "reading-rules-v1";
  dataVersion: string;
  manifest: { path: string; bytes: number; sha256: string };
};

function documentJson(bytes: Uint8Array): unknown {
  try {
    return utf8Json(bytes);
  } catch {
    return fail("document", "规则资料不是有效的 UTF-8 JSON，未展示该资料包。");
  }
}

function parsePointer(bytes: Uint8Array): Pointer {
  const value = documentJson(bytes) as Partial<Pointer> | null;
  const manifest = value?.manifest;
  if (
    !value ||
    typeof value !== "object" ||
    Object.keys(value).length !== 3 ||
    value.formatVersion !== "reading-rules-v1" ||
    typeof value.dataVersion !== "string" ||
    !SHA256.test(value.dataVersion) ||
    !manifest ||
    typeof manifest !== "object" ||
    Object.keys(manifest).length !== 3 ||
    manifest.path !== `versions/${value.dataVersion}/manifest.json` ||
    !Number.isSafeInteger(manifest.bytes) ||
    manifest.bytes! <= 0 ||
    typeof manifest.sha256 !== "string" ||
    !SHA256.test(manifest.sha256)
  )
    return fail("document", "规则资料入口不符合 reading-rules-v1 格式。");
  return value as Pointer;
}

const manifestContract = (bytes: Uint8Array) => {
  const value = documentJson(bytes) as { contractSha256?: unknown } | null;
  return typeof value?.contractSha256 === "string"
    ? value.contractSha256
    : undefined;
};

/**
 * 契约读取器 `contracts/reading-rules-v1/read.mjs` 抛出的报错文案（`Error.message`），按它们分类。
 * 读取器改了文案，这里要跟着改：`tests/load-reading-rules.test.ts` 逐条用读取器真实抛出的错误核对。
 */
export const READER_MESSAGES = {
  /** 分片长度或 SHA-256 与清单不符：`damaged shard: <path>`。 */
  damagedShard: "damaged shard: ",
  /** 清单的版本身份或契约身份与入口、应用不符。 */
  untrustedManifest: "untrusted rules manifest",
  /** 调用时给的版本或契约身份不是 64 位十六进制。 */
  missingIdentity: "missing pinned identity",
} as const;

/** Maps reader failures to the same classes `load-items.ts` uses; never to "no record". */
export function classify(error: unknown): never {
  if (error instanceof RulesLoadError || error instanceof RangeError)
    throw error;
  if (error instanceof DOMException && error.name === "AbortError") throw error;
  const message = error instanceof Error ? error.message : "";
  if (message.startsWith(READER_MESSAGES.damagedShard))
    return fail("integrity", "规则资料分片校验失败，未展示该资料。");
  if (message === READER_MESSAGES.untrustedManifest)
    return fail("version", "规则资料版本身份不一致，未展示该资料包。");
  if (message === READER_MESSAGES.missingIdentity)
    return fail("configuration", "规则资料契约身份未配置，资料未接入。");
  return fail("document", "规则资料不符合 reading-rules-v1 格式，未展示该资料。");
}

function dataBase(root: string): URL {
  return dataRoot(root) ?? fail("configuration", "规则资料地址配置无效，资料未接入。");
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

/**
 * Opens one immutable reading-rules-v1 version: pointer → manifest → pairing check.
 * Rejects before any page request when identity, contract or pairing is wrong.
 */
export async function openRulesRelease({
  root,
  contractSha256,
  sameRelease,
  fetcher = fetch,
}: RulesSourceOptions): Promise<RulesReader> {
  if (!SHA256.test(contractSha256))
    return fail("configuration", "规则资料契约身份未配置，资料未接入。");
  const base = dataBase(root);
  // The pointer is the only mutable file. A network failure may reuse the last copy the
  // browser stored; a bad or missing answer never does. Versioned files are immutable and
  // hash-checked below, so they may come from any cache.
  let pointerBytes: Uint8Array<ArrayBuffer>;
  let unreachable = false;
  const probe: typeof fetch = async (input, init) => {
    try {
      return await fetcher(input, init);
    } catch (error) {
      unreachable = true;
      throw error;
    }
  };
  try {
    pointerBytes = await fetchBytes(
      probe,
      new URL("current.json", base),
      "规则资料入口",
      undefined,
      "no-cache",
    );
  } catch (error) {
    if (!unreachable) throw error;
    pointerBytes = await fetchBytes(
      fetcher,
      new URL("current.json", base),
      "规则资料入口",
      undefined,
      "force-cache",
    );
  }
  const pointer = parsePointer(pointerBytes);
  const versionBase = new URL(`versions/${pointer.dataVersion}/`, base);
  // 不可变文件的坏副本由 `readImmutable` 绕过浏览器缓存重读一次。
  const manifestBytes = await readImmutable(async (cache) => {
    const bytes = await fetchBytes(
      fetcher,
      new URL(pointer.manifest.path, base),
      "规则资料清单",
      pointer.manifest.bytes,
      cache,
    );
    if (
      bytes.byteLength !== pointer.manifest.bytes ||
      (await sha256Hex(bytes)) !== pointer.manifest.sha256
    )
      return fail("integrity", "规则资料清单内容校验失败，未展示该资料包。");
    return bytes;
  });

  // `openRules` validates the manifest and its identity but requests no page yet, so the
  // pairing check below still runs before any collection data is read.
  let reader: Awaited<ReturnType<typeof openRules>> | undefined;
  const readBytes = async (path: string) => {
    if (path === "manifest.json") return manifestBytes;
    const part = reader?.manifest.collections
      .flatMap((c) => c.parts)
      .find((p) => p.path === path);
    if (!part) return fail("document", "规则资料分片不在清单中。");
    // 这里先核对一遍长度和哈希，坏副本才能重读；读取器照常再核对。
    return readImmutable(async (cache) => {
      const bytes = await fetchBytes(
        fetcher,
        new URL(path, versionBase),
        "规则资料分片",
        part.bytes,
        cache,
      );
      if (bytes.byteLength !== part.bytes || (await sha256Hex(bytes)) !== part.sha256)
        return fail("integrity", "规则资料分片校验失败，未展示该资料。");
      return bytes;
    });
  };
  try {
    reader = await openRules(readBytes, pointer.dataVersion, contractSha256);
  } catch (error) {
    if (
      error instanceof Error &&
      error.message === READER_MESSAGES.untrustedManifest
    )
      return manifestContract(manifestBytes) === contractSha256
        ? fail("version", "规则资料版本身份不一致，未展示该资料包。")
        : fail("contract", "规则资料契约身份不受此应用信任，未展示该资料包。");
    return classify(error);
  }
  if (sameRelease && !sameRelease(reader.manifest as RuleManifest))
    return fail("version", "规则资料与道具资料版本不一致，未展示混合资料。");
  const opened = reader;
  return {
    manifest: opened.manifest as RuleManifest,
    page: (name, ordinal) => opened.page(name, ordinal).catch(classify),
    find: (name, id) => opened.find(name, id).catch(classify),
  };
}

/**
 * One source per data root + pairing. Opens lazily, keeps opened readers, pages and rows
 * in memory (a tab reopened offline reads these), and forgets failures so retry works.
 */
export function createRulesSource(options: RulesSourceOptions) {
  let opened: Promise<RulesReader> | undefined;
  const pages = new Map<string, Promise<unknown[]>>();
  const collections = new Map<string, Promise<unknown[]>>();
  const reader = () =>
    (opened ??= openRulesRelease(options).catch((error) => {
      opened = undefined;
      throw error;
    }));
  // 缓存同步写入：同一分片同时被要多次，也只发一次请求。
  const page = <K extends RuleName>(name: K, ordinal: number) => {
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
    return rows as Promise<RuleRows[K][]>;
  };
  /**
   * 一个集合的全部行（按分片顺序），一次读几个分片。清单里没有这个集合或它没有分片就是空数组。
   * 整个集合的结果也留在内存里；失败忘掉，重试再读。
   */
  const all = <K extends RuleName>(name: K) => {
    let rows = collections.get(name);
    if (!rows) {
      rows = (async () => {
        const { manifest } = await reader();
        const count =
          manifest.collections.find((c) => c.name === name)?.parts.length ?? 0;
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
    return rows as Promise<RuleRows[K][]>;
  };
  return {
    reader,
    page,
    all,
    /** Row by business id; `undefined` only when the verified index has no such id. */
    find: async <K extends RuleName>(name: K, id: number) => {
      if (!Number.isSafeInteger(id) || id < 0) return undefined;
      const collection = (await reader()).manifest.collections.find(
        (c) => c.name === name,
      );
      if (!collection) throw new RangeError(`no such rules collection: ${name}`);
      const ordinal = collection.parts.findIndex(
        (part) => part.first <= id && id <= part.last,
      );
      if (ordinal < 0) return undefined;
      return (await page(name, ordinal)).find(
        (row) => (row as { id: number }).id === id,
      );
    },
  };
}
export type RulesSource = ReturnType<typeof createRulesSource>;
