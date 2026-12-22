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
  readImmutable,
  sha256Hex,
  utf8Json,
} from "./data/verified-fetch.ts";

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
 * 拿一份 items.json 字节的副本去做契约校验（长度已相符；哈希由本线程同时核对，不符时结果不用、
 * `signal` 随即取消）。副本归调用方，可以转移给 Worker。返回 `undefined` 表示这次没法在别处校验
 * （例如 Worker 建不起来），由本线程校验。
 */
export type ItemsCheck = (
  bytes: Uint8Array<ArrayBuffer>,
  signal?: AbortSignal,
) => Promise<ItemsCheckResult> | undefined;

/**
 * 「已校验」标记：记住最近一次通过契约校验的 items.json（由应用契约身份和清单登记的 SHA-256 组成）。
 * 同一份契约校验同一份字节结果必然相同，所以标记一致时跳过契约校验，只做长度、哈希、解析和覆盖数检查。
 * 读不到（没有存储、存储不可用）当作没有标记。
 */
export type VerifiedMark = {
  read(): string | null;
  write(value: string): void;
};

/**
 * 让出主线程，按顺序判断：
 * 1. 页面在后台（`visibilityState === "hidden"`）就不让出：没人看得到卡顿，而后台标签的计时器
 *    和任务会被浏览器限到约每秒一次，一份 items.json 要让出几十次，会拖成近一分钟。
 * 2. 有 `scheduler.postTask` 就用后台优先级，页面自己的请求回调、渲染排在前面。
 * 3. 否则用 `MessageChannel`：消息任务没有嵌套 `setTimeout` 的 4ms 下限。收到后先关端口，
 *    否则 Node 单测的进程不会退出。连它都没有才用 `setTimeout`。
 */
const yieldToPage = (): Promise<unknown> => {
  const runtime = globalThis as {
    document?: { visibilityState?: string };
    scheduler?: {
      postTask?: (task: () => void, options: { priority: "background" }) => Promise<void>;
    };
  };
  if (runtime.document?.visibilityState === "hidden") return Promise.resolve();
  if (runtime.scheduler?.postTask)
    return runtime.scheduler.postTask(() => {}, { priority: "background" });
  if (typeof MessageChannel === "function")
    return new Promise((resolve) => {
      const channel = new MessageChannel();
      channel.port1.onmessage = () => {
        channel.port1.close();
        resolve(undefined);
      };
      channel.port2.postMessage(null);
    });
  return new Promise((resolve) => setTimeout(resolve, 0));
};

/** 每段解码的字节数、每段解析的字符数：每段只占主线程十几毫秒。 */
const DECODE_SLICE = 1 << 23;
const PARSE_SLICE = 1 << 21;

/**
 * 严格 UTF-8 分段解码，段与段之间让出主线程；坏字节照样抛 `TypeError`。每段开始前看一眼 `signal`，
 * 读取取消了就抛它的原因，不再解码剩下的段。
 */
export async function decodeInSlices(
  bytes: Uint8Array<ArrayBuffer>,
  signal?: AbortSignal,
  sliceBytes = DECODE_SLICE,
) {
  const decoder = new TextDecoder("utf-8", { fatal: true });
  const parts: string[] = [];
  for (let offset = 0; offset < bytes.byteLength; offset += sliceBytes) {
    if (offset) await yieldToPage();
    signal?.throwIfAborted();
    const end = Math.min(offset + sliceBytes, bytes.byteLength);
    parts.push(decoder.decode(bytes.subarray(offset, end), { stream: end < bytes.byteLength }));
  }
  parts.push(decoder.decode());
  return parts.join("");
}

/** 生产端写出的 items.json 开头：`{"formatVersion":"…","items":[`（紧凑 JSON，没有别的键）。 */
const ITEMS_HEAD = /^\{"formatVersion":("(?:[^"\\]|\\.)*"),"items":\[/;
/** 两个相邻道具之间：上一个对象结束、下一个以 `"id"` 键开头。JSON 字符串里不会有未转义的 `"`。 */
const ITEM_GAP = '},{"id":';

/**
 * 与 `JSON.parse(text)` 结果相同，但把 `items` 数组按道具切成若干段分别解析，段与段之间让出主线程，
 * 不形成一个几百毫秒的长任务。只认生产端的紧凑写法；不是这个样子，或某段切在了嵌套对象中间
 * （那一段的括号必然不配对，解析报错），就整份 `JSON.parse`，坏 JSON 照样抛 `SyntaxError`。
 * 每段开始前看一眼 `signal`，读取取消了就抛它的原因，不退回整份解析。
 */
export async function parseItemsText(
  text: string,
  sliceChars = PARSE_SLICE,
  signal?: AbortSignal,
): Promise<unknown> {
  const head = ITEMS_HEAD.exec(text);
  let end = text.length;
  while (end > 0 && " \t\n\r".includes(text[end - 1]!)) end -= 1;
  if (!head || !text.startsWith("]}", end - 2) || end - 2 < head[0].length)
    return JSON.parse(text);
  const last = end - 2;
  const items: unknown[] = [];
  try {
    let start = head[0].length;
    while (start < last) {
      await yieldToPage();
      signal?.throwIfAborted();
      const gap = text.indexOf(ITEM_GAP, start + sliceChars);
      const stop = gap < 0 || gap >= last ? last : gap + 1;
      const rows: unknown = JSON.parse(`[${text.slice(start, stop)}]`);
      if (!Array.isArray(rows)) throw new SyntaxError("not an array");
      for (const row of rows) items.push(row);
      start = stop === last ? last : stop + 1;
    }
  } catch {
    signal?.throwIfAborted();
    return JSON.parse(text);
  }
  return { formatVersion: JSON.parse(head[1]!) as unknown, items };
}

/** 每个交出的 release 读自哪个入口登记的清单（路径、长度、SHA-256），用来判断版本没变。 */
const pointerOf = new WeakMap<ItemsRelease, Pointer["manifest"]>();

export async function loadItemsRelease({
  root,
  contract,
  signal,
  fetcher = fetch,
  checkItems,
  verified,
  previous,
  onManifest,
}: {
  root: string;
  contract: Contract;
  signal?: AbortSignal;
  fetcher?: typeof fetch;
  /** 不传就在本线程校验（Node 单测走这里）；浏览器里由 `use-items` 传入 Worker 版本。 */
  checkItems?: ItemsCheck;
  /** 不传就每次都校验（Node 单测默认）；浏览器里由 `use-items` 传入本机存储版本。 */
  verified?: VerifiedMark;
  /**
   * 上一次交出的 release。入口里的资料版本和清单登记（路径、长度、SHA-256）都没变、清单照常通过
   * 校验时原样返回它，不再请求 items.json。
   */
  previous?: ItemsRelease;
  /**
   * 清单通过契约身份和版本身份校验后、请求 items.json 之前调用，让只需要清单的界面先用上它。
   * 之后 items.json 失败时整次读取照常失败。
   */
  onManifest?: (manifest: Manifest) => void;
}): Promise<ItemsRelease> {
  const base = dataRoot(root);
  if (!base) return fail("configuration", "资料地址配置无效，资料未接入。");

  /**
   * 入口 current.json 是唯一会变的文件，每次向服务器确认；请求本身失败（断网）时退回浏览器缓存里的
   * 上一份，与规则、任务、图标三包相同。服务器答了错误（HTTP 错误、坏内容）不退回。
   */
  async function readEntry(url: URL, label: string) {
    let unreachable = false;
    const probe: typeof fetch = async (input, init) => {
      try {
        return await fetcher(input, init);
      } catch (error) {
        unreachable = true;
        throw error;
      }
    };
    const entry = (through: typeof fetch, cache: RequestCache) =>
      readBytes(url, { fetcher: through, label, cache, fail, tooLong: "未展示该资料包。", signal });
    try {
      return await entry(probe, "no-cache");
    } catch (error) {
      if (!unreachable || signal?.aborted) throw error;
      return entry(fetcher, "force-cache");
    }
  }

  // versions/<sha>/ 下的清单和道具资料不可变，长度和 SHA-256 照样逐字节校验，所以可以直接用浏览器
  // 缓存里的副本；副本坏了由 `readImmutable` 绕过缓存重读一次。
  function read(
    url: URL,
    label: string,
    expected: File,
    /** 长度相符后、算哈希之前拿到字节（items.json 用它提前开始契约校验）；重读时再调一次。 */
    beforeHash?: (bytes: Uint8Array<ArrayBuffer>) => void,
  ) {
    return readImmutable(async (cache) => {
      const bytes = await readBytes(url, {
        fetcher,
        label,
        cache,
        fail,
        tooLong: "未展示该资料包。",
        expectedBytes: expected.bytes,
        signal,
      });
      if (bytes.byteLength !== expected.bytes)
        return fail("integrity", `${label}字节长度不符，未展示该资料包。`);
      beforeHash?.(bytes);
      if ((await sha256Hex(bytes)) !== expected.sha256)
        return fail("integrity", `${label}内容校验失败，未展示该资料包。`);
      signal?.throwIfAborted();
      return bytes;
    });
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
   * 读 items.json 并得到通过契约校验的文档。契约校验（整份 `assertDocument`）最慢，所以字节长度一相符，
   * 就把一份副本交给 `checkItems`，与本线程的哈希、分段解码和解析同时进行；校验结果只在哈希相符后采用，
   * 两边都完成才算通过。哈希不符或读取失败时停掉校验。坏的 UTF-8／JSON 照旧报「不是有效的 UTF-8 JSON」。
   */
  async function itemsDocument(url: URL, expected: File, mark: string): Promise<Items> {
    const known = readMark() === mark;
    // 每读一遍换一个：坏副本重读时，上一遍交出去的校验作废停掉，换成重读字节的校验。
    let checking = new AbortController();
    const stop = () => checking.abort();
    signal?.addEventListener("abort", stop, { once: true });
    let elsewhere: Promise<ItemsCheckResult> | undefined;
    try {
      const bytes = await read(url, "道具资料", expected, (raw) => {
        checking.abort();
        checking = new AbortController();
        elsewhere = undefined;
        if (known || !checkItems) return;
        // 副本和原件一样大（正式包约 88 MB），内存紧时可能分配不出来：那就不交给别处，由本线程校验。
        let copy: Uint8Array<ArrayBuffer>;
        try {
          copy = raw.slice();
        } catch {
          return;
        }
        elsewhere = checkItems(copy, checking.signal);
      });
      let text: string;
      try {
        text = await decodeInSlices(bytes, signal);
      } catch {
        signal?.throwIfAborted();
        return fail("document", "资料不是有效的 UTF-8 JSON，未展示该资料包。");
      }
      let value: unknown;
      try {
        value = await parseItemsText(text, PARSE_SLICE, signal);
      } catch {
        signal?.throwIfAborted();
        return fail("document", "资料不是有效的 UTF-8 JSON，未展示该资料包。");
      }
      // 标记一致或别处校验通过时，解析结果就是同一份已校验字节的 JSON，按契约类型交出。
      if (known) return value as Items;
      const result = (await elsewhere) ?? "unchecked";
      signal?.throwIfAborted();
      if (result === "invalid") return fail("document", FORMAT_MESSAGE);
      const document = result === "valid" ? (value as Items) : validate("items", value);
      writeMark(mark);
      return document;
    } finally {
      stop();
      signal?.removeEventListener("abort", stop);
    }
  }

  function readMark() {
    try {
      return verified?.read() ?? null;
    } catch {
      return null;
    }
  }
  function writeMark(value: string) {
    try {
      verified?.write(value);
    } catch {
      // 存不下标记只是下次再校验一遍。
    }
  }

  const current = validate(
    "pointer",
    documentJson(await readEntry(new URL("current.json", base), "资料入口")),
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
  signal?.throwIfAborted();
  // 清单（不到 1 KB）每次照样请求并校验，坏了照常报错；它与上次交出的 release 读自同一份登记
  // （路径、长度、SHA-256 都相同）就是同一个版本，不再请求 items.json。
  const before = previous && pointerOf.get(previous);
  if (
    previous &&
    before &&
    previous.manifest.dataVersion === manifest.dataVersion &&
    before.path === current.manifest.path &&
    before.bytes === current.manifest.bytes &&
    before.sha256 === current.manifest.sha256
  )
    return previous;
  onManifest?.(manifest);
  const document = await itemsDocument(
    new URL(manifest.items.path, manifestUrl),
    manifest.items,
    `${contract.sha256}\n${manifest.items.sha256}`,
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
  const release = { manifest, items };
  pointerOf.set(release, current.manifest);
  return release;
}
