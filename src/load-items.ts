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
import { dataRoot, readBytes, sha256Hex, utf8Json } from "./data/verified-fetch.ts";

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

export async function loadItemsRelease({
  root,
  contract,
  signal,
  fetcher = fetch,
}: {
  root: string;
  contract: Contract;
  signal?: AbortSignal;
  fetcher?: typeof fetch;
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

  function validate(kind: "pointer", bytes: Uint8Array<ArrayBuffer>): Pointer;
  function validate(kind: "manifest", bytes: Uint8Array<ArrayBuffer>): Manifest;
  function validate(kind: "items", bytes: Uint8Array<ArrayBuffer>): Items;
  function validate(
    kind: "pointer" | "manifest" | "items",
    bytes: Uint8Array<ArrayBuffer>,
  ) {
    try {
      // Overloads describe each document; the common validator owns all schema rules.
      if (kind === "pointer")
        return assertDocument("pointer", documentJson(bytes));
      if (kind === "manifest")
        return assertDocument("manifest", documentJson(bytes));
      return assertDocument("items", documentJson(bytes));
    } catch (error) {
      if (error instanceof ItemsLoadError) throw error;
      return fail("document", "资料不符合 items-v1 格式，未展示该资料包。");
    }
  }

  const current = validate(
    "pointer",
    await read(new URL("current.json", base), "资料入口"),
  );
  const manifestUrl = new URL(current.manifest.path, base);
  const manifest = validate(
    "manifest",
    await read(manifestUrl, "资料清单", current.manifest),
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
  const document = validate(
    "items",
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
