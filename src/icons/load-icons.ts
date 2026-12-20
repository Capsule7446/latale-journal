import {
  assertChunk,
  assertManifest,
  assertPointer,
  compareKeys,
  imageName,
  versionInput,
} from "../../contracts/icons-v1/validate.mjs";
import { assertImageFile } from "../../contracts/icons-v1/webp.mjs";
import type {
  CollectionRows,
  FramesRow,
  ImagesRow,
  ItemIconsRow,
  Manifest,
  Pointer,
  ShardKeys,
} from "../../contracts/icons-v1/types.d.ts";

export const DEFAULT_ICONS_ROOT = "/data/icons-v1/";
export type IconsName = keyof CollectionRows;
export type IconsLoadErrorCode =
  | "configuration"
  | "request"
  | "document"
  | "integrity"
  | "contract"
  | "version"
  /** A key the package must contain is absent: the package is incomplete, not "no icon". */
  | "incomplete";

export class IconsLoadError extends Error {
  readonly code: IconsLoadErrorCode;
  constructor(code: IconsLoadErrorCode, message: string) {
    super(message);
    this.name = "IconsLoadError";
    this.code = code;
  }
}

const fail = (code: IconsLoadErrorCode, message: string): never => {
  throw new IconsLoadError(code, message);
};
const SHA256 = /^[a-f0-9]{64}$/;
const POINTER_LIMIT = 16384;

export type IconsSourceOptions = {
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
    return fail("document", `${label}不是有效的 UTF-8 JSON，未使用该图标包。`);
  }
}

function dataBase(root: string): URL {
  try {
    const base = new URL(root.endsWith("/") ? root : `${root}/`, globalThis.location?.href);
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
    return fail("configuration", "图标资料地址配置无效，图标资料未接入。");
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
    response = await fetcher(url, { credentials: "omit", redirect: "error", cache });
  } catch {
    return fail("request", `${label}请求失败，请检查网络后重试。`);
  }
  if (!response.ok) return fail("request", `${label}请求失败（HTTP ${response.status}），请重试。`);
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
        return fail("integrity", `${label}字节长度不符，未使用该图标。`);
      }
      chunks.push(value);
    }
  } catch (error) {
    if (error instanceof IconsLoadError) throw error;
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

/** A frame's real size from its row: 32×32, or 54×54 for beauty atlases. */
export type FrameSize = { width: number; height: number };

export type IconsReader = {
  manifest: Manifest;
  page<K extends IconsName>(name: K, ordinal: number): Promise<CollectionRows[K][]>;
  /**
   * The verified bytes of `files/<pixelSha256>.webp`: length, SHA-256 and a lossless WebP header of a
   * contract size (32×32 or 54×54); with `size` (the frame row's width/height) the header must match it.
   */
  image(row: ImagesRow, size?: FrameSize): Promise<Uint8Array<ArrayBuffer>>;
};

/**
 * Opens one immutable icons-v1 version: pointer → manifest → identity checks. It rejects before
 * any collection page or image is requested when the manifest, its version identity or its
 * contract differ. `workspace-candidate` manifests are opened too: the caller shows `manifest.kind`.
 */
export async function openIconsRelease({
  root,
  contractSha256,
  fetcher = fetch,
}: IconsSourceOptions): Promise<IconsReader> {
  if (!SHA256.test(contractSha256))
    return fail("configuration", "图标资料契约身份未配置，图标资料未接入。");
  const base = dataBase(root);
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
    pointerBytes = await fetchBytes(probe, new URL("current.json", base), "图标资料入口", POINTER_LIMIT, "no-cache");
  } catch (error) {
    if (!unreachable) throw error;
    pointerBytes = await fetchBytes(fetcher, new URL("current.json", base), "图标资料入口", POINTER_LIMIT, "force-cache");
  }
  let pointer: Pointer;
  try {
    pointer = assertPointer(documentJson(pointerBytes, "图标资料入口"));
  } catch (error) {
    if (error instanceof IconsLoadError) throw error;
    return fail("document", "图标资料入口不符合 icons-v1 格式，未使用该图标包。");
  }
  const versionBase = new URL(`versions/${pointer.dataVersion}/`, base);
  const manifestBytes = await fetchBytes(
    fetcher,
    new URL(pointer.manifest.path, base),
    "图标资料清单",
    pointer.manifest.bytes,
    "force-cache",
  );
  if (
    manifestBytes.byteLength !== pointer.manifest.bytes ||
    (await hash(manifestBytes)) !== pointer.manifest.sha256
  )
    return fail("integrity", "图标资料清单内容校验失败，未使用该图标包。");
  const raw = documentJson(manifestBytes, "图标资料清单");
  const declared = (raw as { contractSha256?: unknown } | null)?.contractSha256;
  if (typeof declared === "string" && declared !== contractSha256)
    return fail("contract", "图标资料契约身份不受此应用信任，未使用该图标包。");
  let manifest: Manifest;
  try {
    manifest = assertManifest(raw);
  } catch {
    return fail("document", "图标资料清单不符合 icons-v1 格式，未使用该图标包。");
  }
  if (
    manifest.contractSha256 !== contractSha256 ||
    manifest.dataVersion !== pointer.dataVersion ||
    (await hash(new TextEncoder().encode(versionInput(manifest)) as Uint8Array<ArrayBuffer>)) !==
      pointer.dataVersion
  )
    return fail("version", "图标资料版本身份不一致，未使用该图标包。");

  const page = async <K extends IconsName>(name: K, ordinal: number) => {
    const part = manifest.collections[name].parts[ordinal] as
      | { path: string; bytes: number; sha256: string; count: number; first: ShardKeys[K]; last: ShardKeys[K] }
      | undefined;
    if (!part) throw new RangeError(`no such icons page: ${name}/${ordinal}`);
    const bytes = await fetchBytes(fetcher, new URL(part.path, versionBase), "图标资料分片", part.bytes, "force-cache");
    if (bytes.byteLength !== part.bytes || (await hash(bytes)) !== part.sha256)
      return fail("integrity", "图标资料分片校验失败，未使用该分片。");
    try {
      return assertChunk(name, documentJson(bytes, "图标资料分片"), part).rows as CollectionRows[K][];
    } catch (error) {
      if (error instanceof IconsLoadError) throw error;
      return fail("document", "图标资料分片不符合 icons-v1 格式，未使用该分片。");
    }
  };
  const image = async (row: ImagesRow, size?: FrameSize) => {
    const bytes = await fetchBytes(
      fetcher,
      new URL(`files/${imageName(row.pixelSha256)}`, base),
      "图标图片",
      row.bytes,
      "force-cache",
    );
    try {
      assertImageFile(bytes, row, size);
    } catch {
      return fail("integrity", "图标图片不是契约规定尺寸的无损 WebP，未使用该图标。");
    }
    if ((await hash(bytes)) !== row.sha256) return fail("integrity", "图标图片内容校验失败，未使用该图标。");
    return bytes;
  };
  return { manifest, page, image };
}

/** What the package says about one icon: a verified image, or a missing reason from the fixed vocabulary. */
export type IconLookup =
  | { state: "ok"; file: string; bytes: Uint8Array<ArrayBuffer>; width: number; height: number }
  | { state: "missing"; reason: ItemMissingReason | FrameMissingReason }
  /** A test subset that does not cover the key: shown as 图标资料未接入, not as a missing reason. */
  | { state: "uncovered" };
type FrameValue = FramesRow["frame"];
type ItemValue = ItemIconsRow["icon"];
export type FrameMissingReason = Extract<FrameValue, { state: "missing" }>["reason"];
export type ItemMissingReason = Extract<ItemValue, { state: "missing" }>["reason"];

/**
 * One source per data root. Opens lazily, keeps the reader, every page and every verified image in
 * memory, and forgets failures so a retry works.
 */
export function createIconsSource(options: IconsSourceOptions) {
  let opened: Promise<IconsReader> | undefined;
  const pages = new Map<string, Promise<unknown[]>>();
  // Keyed by file and size: an image is verified against the size of the frame that asked for it.
  const images = new Map<string, Promise<Uint8Array<ArrayBuffer>>>();
  const reader = () =>
    (opened ??= openIconsRelease(options).catch((error) => {
      opened = undefined;
      throw error;
    }));
  const page = async <K extends IconsName>(name: K, ordinal: number) => {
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
  /** One row by key: the shard whose manifest range holds it is the only one read. */
  const find = async <K extends IconsName>(name: K, key: ShardKeys[K]) => {
    const { manifest } = await reader();
    const compare = compareKeys[name] as (a: ShardKeys[K], b: ShardKeys[K]) => number;
    const parts = manifest.collections[name].parts as unknown as Array<{
      first: ShardKeys[K];
      last: ShardKeys[K];
    }>;
    const ordinal = parts.findIndex((part) => compare(part.first, key) <= 0 && compare(key, part.last) <= 0);
    if (ordinal < 0) return undefined;
    const rows = await page(name, ordinal);
    return rows.find((row) => compare(rowKey(name, row) as ShardKeys[K], key) === 0);
  };
  const rowKey = (name: IconsName, row: CollectionRows[IconsName]) =>
    name === "frames"
      ? { resourceId: (row as FramesRow).resourceId, index: (row as FramesRow).index }
      : name === "images"
        ? (row as ImagesRow).pixelSha256
        : (row as ItemIconsRow).id;
  const image = async (file: string, size?: FrameSize): Promise<Uint8Array<ArrayBuffer>> => {
    const key = size ? `${file}@${size.width}x${size.height}` : file;
    let bytes = images.get(key);
    if (!bytes) {
      bytes = (async () => {
        const name = file.replace(/\.webp$/, "");
        const row = (await find("images", name)) as ImagesRow | undefined;
        if (!row) return fail("incomplete", "图标包缺少图片登记，未使用该图标。");
        return (await reader()).image(row, size);
      })().catch((error) => {
        images.delete(key);
        throw error;
      });
      images.set(key, bytes);
    }
    return bytes;
  };
  /** A frame key's result. A key the full package lacks is `incomplete` (an error), never "no icon". */
  const frame = async (resourceId: number, index: number): Promise<IconLookup> => {
    const row = (await find("frames", { resourceId, index })) as FramesRow | undefined;
    if (!row) {
      const { manifest } = await reader();
      if (manifest.scope === "producer-test-subset") return { state: "uncovered" };
      return fail("incomplete", "图标包缺少该图标的帧记录，图标资料不完整。");
    }
    if (row.frame.state === "missing") return { state: "missing", reason: row.frame.reason };
    const { file, width, height } = row.frame;
    return { state: "ok", file, width, height, bytes: await image(file, { width, height }) };
  };
  /** An item's icon: its itemIcons row, then the frame key it points to. */
  const item = async (id: number): Promise<IconLookup> => {
    const row = (await find("itemIcons", id)) as ItemIconsRow | undefined;
    if (!row) {
      const { manifest } = await reader();
      if (manifest.scope === "producer-test-subset") return { state: "uncovered" };
      return fail("incomplete", "图标包缺少该道具的图标记录，图标资料不完整。");
    }
    if (row.icon.state === "missing") return { state: "missing", reason: row.icon.reason };
    return frame(row.icon.resourceId, row.icon.index);
  };
  return { reader, page, find, image, frame, item };
}
export type IconsSource = ReturnType<typeof createIconsSource>;
