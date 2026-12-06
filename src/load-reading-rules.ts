import { openRules } from "../contracts/reading-rules-v1/read.mjs";
import type {
  RuleManifest,
  RuleRows,
} from "../contracts/reading-rules-v1/types.d.ts";

export const DEFAULT_RULES_ROOT = "/data/reading-rules-v1/";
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

const hash = async (bytes: Uint8Array<ArrayBuffer>) =>
  [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");

function documentJson(bytes: Uint8Array): unknown {
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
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

/** Maps reader failures to the same classes `load-items.ts` uses; never to "no record". */
function classify(error: unknown): never {
  if (error instanceof RulesLoadError || error instanceof RangeError)
    throw error;
  if (error instanceof DOMException && error.name === "AbortError") throw error;
  const message = error instanceof Error ? error.message : "";
  if (/^damaged shard/.test(message))
    return fail("integrity", "规则资料分片校验失败，未展示该资料。");
  if (message === "untrusted rules manifest")
    return fail("version", "规则资料版本身份不一致，未展示该资料包。");
  if (message === "missing pinned identity")
    return fail("configuration", "规则资料契约身份未配置，资料未接入。");
  return fail("document", "规则资料不符合 reading-rules-v1 格式，未展示该资料。");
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
    return fail("configuration", "规则资料地址配置无效，资料未接入。");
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
    if (error instanceof RulesLoadError) throw error;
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
      16384,
      "no-cache",
    );
  } catch (error) {
    if (!unreachable) throw error;
    pointerBytes = await fetchBytes(
      fetcher,
      new URL("current.json", base),
      "规则资料入口",
      16384,
      "force-cache",
    );
  }
  const pointer = parsePointer(pointerBytes);
  const versionBase = new URL(`versions/${pointer.dataVersion}/`, base);
  const manifestBytes = await fetchBytes(
    fetcher,
    new URL(pointer.manifest.path, base),
    "规则资料清单",
    pointer.manifest.bytes,
    "force-cache",
  );
  if (
    manifestBytes.byteLength !== pointer.manifest.bytes ||
    (await hash(manifestBytes)) !== pointer.manifest.sha256
  )
    return fail("integrity", "规则资料清单内容校验失败，未展示该资料包。");

  // `openRules` validates the manifest and its identity but requests no page yet, so the
  // pairing check below still runs before any collection data is read.
  let reader: Awaited<ReturnType<typeof openRules>> | undefined;
  const readBytes = async (path: string) => {
    if (path === "manifest.json") return manifestBytes;
    const part = reader?.manifest.collections
      .flatMap((c) => c.parts)
      .find((p) => p.path === path);
    if (!part) return fail("document", "规则资料分片不在清单中。");
    return fetchBytes(
      fetcher,
      new URL(path, versionBase),
      "规则资料分片",
      part.bytes,
      "force-cache",
    );
  };
  try {
    reader = await openRules(readBytes, pointer.dataVersion, contractSha256);
  } catch (error) {
    if (error instanceof Error && error.message === "untrusted rules manifest")
      return fail(
        manifestContract(manifestBytes) === contractSha256 ? "version" : "contract",
        manifestContract(manifestBytes) === contractSha256
          ? "规则资料版本身份不一致，未展示该资料包。"
          : "规则资料契约身份不受此应用信任，未展示该资料包。",
      );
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
  const reader = () =>
    (opened ??= openRulesRelease(options).catch((error) => {
      opened = undefined;
      throw error;
    }));
  const page = async <K extends RuleName>(name: K, ordinal: number) => {
    const key = `${name}/${ordinal}`;
    let rows = pages.get(key);
    if (!rows) {
      rows = (await reader()).page(name, ordinal).catch((error) => {
        pages.delete(key);
        throw error;
      });
      pages.set(key, rows);
    }
    return rows as Promise<RuleRows[K][]>;
  };
  return {
    reader,
    page,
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
