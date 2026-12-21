import {
  assertDocument,
  releaseIdentity,
} from "../contracts/items-v1/validate.mjs";
import type {
  Contract,
  File,
  Item,
  Items,
  Manifest,
  Pointer,
} from "../contracts/items-v1/types.d.ts";
import {
  dataRoot,
  readBytes,
  sha256Hex,
  utf8Json,
  utf8Text,
} from "./data/verified-fetch.ts";

export const DEFAULT_ITEMS_ROOT = "/data/items-v1/";
export type ItemsRelease = { manifest: Manifest; items: Item[] };
export type LoadErrorCode =
  | "configuration"
  | "request"
  | "document"
  | "integrity"
  | "contract"
  | "version"
  | "coverage";

export class ItemsLoadError extends Error {
  readonly code: LoadErrorCode;
  constructor(code: LoadErrorCode, message: string) {
    super(message);
    this.name = "ItemsLoadError";
    this.code = code;
  }
}

const fail = (code: LoadErrorCode, message: string): never => {
  throw new ItemsLoadError(code, message);
};

function documentJson(bytes: Uint8Array<ArrayBuffer>): unknown {
  try {
    return utf8Json(bytes);
  } catch {
    return fail("document", "资料不是有效的 UTF-8 JSON，未展示该资料包。");
  }
}

const FORMAT_MESSAGE = "资料不符合 items-v1 格式，未展示该资料包。";

/**
 * items.json 的契约校验（`assertDocument("items", …)`）放到别处跑的结果：
 * `valid` 通过；`invalid` 不符合契约（含解析失败）；`unchecked` 没能校验（例如 Worker 加载失败），
 * 由本线程照常校验。
 */
export type ItemsCheckResult = "valid" | "invalid" | "unchecked";
/**
 * 拿到已通过长度和 SHA-256 校验的 items.json 字节去做契约校验。字节可能被转移走（Worker），
 * 调用之后本线程不再读它。返回 `undefined` 表示这次没法在别处校验（例如 Worker 建不起来），
 * 由本线程校验。
 */
export type ItemsCheck = (
  bytes: Uint8Array<ArrayBuffer>,
  signal?: AbortSignal,
) => Promise<ItemsCheckResult> | undefined;

export async function loadItemsRelease({
  root,
  contract,
  signal,
  fetcher = fetch,
  checkItems,
}: {
  root: string;
  contract: Contract;
  signal?: AbortSignal;
  fetcher?: typeof fetch;
  /** 不传就在本线程校验（Node 单测走这里）；浏览器里由 `use-items` 传入 Worker 版本。 */
  checkItems?: ItemsCheck;
}): Promise<ItemsRelease> {
  const base = dataRoot(root);
  if (!base) return fail("configuration", "资料地址配置无效，资料未接入。");

  // 只有入口 current.json 会变，每次向服务器确认；versions/<sha>/ 下的清单和道具资料不可变，
  // 长度和 SHA-256 照样逐字节校验，所以可以直接用浏览器缓存里的副本。
  async function read(url: URL, label: string, expected?: File) {
    const bytes = await readBytes(url, {
      fetcher,
      label,
      cache: expected ? "force-cache" : "no-cache",
      fail,
      tooLong: "未展示该资料包。",
      expectedBytes: expected?.bytes,
      signal,
    });
    if (expected && bytes.byteLength !== expected.bytes)
      return fail("integrity", `${label}字节长度不符，未展示该资料包。`);
    if (expected && (await sha256Hex(bytes)) !== expected.sha256)
      return fail("integrity", `${label}内容校验失败，未展示该资料包。`);
    signal?.throwIfAborted();
    return bytes;
  }

  function validate(kind: "pointer", value: unknown): Pointer;
  function validate(kind: "manifest", value: unknown): Manifest;
  function validate(kind: "items", value: unknown): Items;
  function validate(kind: "pointer" | "manifest" | "items", value: unknown) {
    try {
      // Overloads describe each document; the common validator owns all schema rules.
      if (kind === "pointer") return assertDocument("pointer", value);
      if (kind === "manifest") return assertDocument("manifest", value);
      return assertDocument("items", value);
    } catch {
      return fail("document", FORMAT_MESSAGE);
    }
  }

  /**
   * 解码在本线程先做（字节随后可能被转移走），再把字节交给 `checkItems` 校验，同时本线程解析；
   * 两边都完成才算通过。坏的 UTF-8／JSON 照旧报「不是有效的 UTF-8 JSON」。
   */
  async function itemsDocument(bytes: Uint8Array<ArrayBuffer>): Promise<Items> {
    let text: string;
    try {
      text = utf8Text(bytes);
    } catch {
      return fail("document", "资料不是有效的 UTF-8 JSON，未展示该资料包。");
    }
    // 先让出一次：解码和解析各成一段任务，不连成一个长任务。
    await new Promise((resolve) => setTimeout(resolve, 0));
    const elsewhere = checkItems?.(bytes, signal);
    let value: unknown;
    try {
      value = JSON.parse(text);
    } catch {
      return fail("document", "资料不是有效的 UTF-8 JSON，未展示该资料包。");
    }
    const result = (await elsewhere) ?? "unchecked";
    signal?.throwIfAborted();
    if (result === "invalid") return fail("document", FORMAT_MESSAGE);
    // 别处校验通过时，解析结果就是同一份字节的 JSON，按契约类型交出。
    return result === "valid" ? (value as Items) : validate("items", value);
  }

  const current = validate(
    "pointer",
    documentJson(await read(new URL("current.json", base), "资料入口")),
  );
  const manifestUrl = new URL(current.manifest.path, base);
  const manifest = validate(
    "manifest",
    documentJson(await read(manifestUrl, "资料清单", current.manifest)),
  );
  if (
    manifest.contract.sourceCommit !== contract.sourceCommit ||
    manifest.contract.sha256 !== contract.sha256
  )
    return fail("contract", "资料契约身份不受此应用信任，未展示该资料包。");
  if (
    manifest.dataVersion !== current.dataVersion ||
    (await sha256Hex(new TextEncoder().encode(releaseIdentity(manifest)))) !==
      current.dataVersion
  )
    return fail("version", "资料版本身份不一致，未展示该资料包。");
  const document = await itemsDocument(
    await read(
      new URL(manifest.items.path, manifestUrl),
      "道具资料",
      manifest.items,
    ),
  );
  const { items } = document;
  const coverage = manifest.coverage;
  if (
    items.length !== coverage.count ||
    (coverage.kind === "producer-test-subset" &&
      !items.every((item, index) => item.id === coverage.selection[index]))
  )
    return fail("coverage", "资料覆盖数量或测试范围不符，未展示该资料包。");
  signal?.throwIfAborted();
  return { manifest, items };
}
