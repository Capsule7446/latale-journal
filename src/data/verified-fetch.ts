/**
 * 四个资料包（items、reading-rules、quests、icons）共用的读取底层：地址校验、流式限长读取、
 * SHA-256、UTF-8 JSON 解码。错误类、错误码和提示文案归各包，这里只通过 `fail` 回调抛出，
 * 所以各包报给界面的文字逐字不变。
 */

/** 各包自己的抛错函数：只会收到 `request`（请求、响应、读取中断）和 `integrity`（超长）。 */
export type ReadFail = (code: "request" | "integrity", message: string) => never;

/** 没有清单给出长度的文件（各包的 `current.json`）最多读这么多字节。 */
export const ENTRY_LIMIT = 16384;

/**
 * 资料根地址：只认 http/https，且不带查询串、片段和凭据；不合格返回 `undefined`，
 * 由调用方报各自的「地址配置无效」。
 */
export function dataRoot(root: string): URL | undefined {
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
      return undefined;
    return base;
  } catch {
    return undefined;
  }
}

export const sha256Hex = async (bytes: Uint8Array<ArrayBuffer>) =>
  [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");

/** 严格 UTF-8 解码：坏字节抛 `TypeError`，不替换成 U+FFFD。 */
export const utf8Text = (bytes: Uint8Array) =>
  new TextDecoder("utf-8", { fatal: true }).decode(bytes);

/** 严格 UTF-8 ＋ JSON.parse；失败原样抛出，由调用方换成各包的 `document` 错误。 */
export const utf8Json = (bytes: Uint8Array): unknown => JSON.parse(utf8Text(bytes));

export type ReadOptions = {
  fetcher: typeof fetch;
  label: string;
  cache: RequestCache;
  fail: ReadFail;
  /** 超长时的文案后半句，如「未展示该资料包。」；前半句固定为「<label>字节长度不符，」。 */
  tooLong: string;
  /**
   * 清单登记的字节数：按它预先分配缓冲区边读边写，超出立刻报 `integrity`。读到的比它短时
   * 返回实际读到的部分，长度是否相符由调用方按各包规则判定。没有清单（入口文件）时不传，
   * 上限为 `ENTRY_LIMIT`。
   */
  expectedBytes?: number;
  /** 传了就随请求一起取消；取消时原样抛出 `AbortError`，不换成「请求失败」。 */
  signal?: AbortSignal;
};

/**
 * 读一个不可变文件（`versions/<sha>/` 下的清单、资料、分片，`files/` 下的图标）：`read` 先用
 * `force-cache` 跑一遍；它报 `integrity`（长度、哈希或图片头不符）时，浏览器缓存里可能是一份坏副本，
 * 就用 `reload` 绕过缓存再跑一遍（同时替换缓存里的副本），这次再不符才把错误交出去。别的错误
 * （请求失败、格式、取消）原样抛出，不重读。`read` 必须自己做完长度和哈希校验。
 */
export async function readImmutable<T>(read: (cache: RequestCache) => Promise<T>): Promise<T> {
  try {
    return await read("force-cache");
  } catch (error) {
    if ((error as { code?: unknown } | null)?.code !== "integrity") throw error;
    return read("reload");
  }
}

/** 请求一个资料文件并读出全部字节；不做哈希，哈希与长度相符由调用方校验。 */
export async function readBytes(
  url: URL,
  { fetcher, label, cache, fail, tooLong, expectedBytes, signal }: ReadOptions,
): Promise<Uint8Array<ArrayBuffer>> {
  let response: Response;
  try {
    response = await fetcher(url, {
      ...(signal ? { signal } : {}),
      credentials: "omit",
      redirect: "error",
      cache,
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    return fail("request", `${label}请求失败，请检查网络后重试。`);
  }
  if (!response.ok)
    return fail(
      "request",
      `${label}请求失败（HTTP ${response.status}），请重试。`,
    );
  const reader = response.body?.getReader();
  if (!reader) return fail("request", `${label}响应为空，请重试。`);
  const limit = expectedBytes ?? ENTRY_LIMIT;
  // 有登记长度就一次分配到位；入口文件很小，按块收集再拼起来。登记的长度大到分配不出来时
  // 也按块收集：上限照旧，真实文件读完后由调用方按长度不符拒绝，不因分配失败变成别的错误。
  let buffer: Uint8Array<ArrayBuffer> | undefined;
  if (expectedBytes !== undefined)
    try {
      buffer = new Uint8Array(expectedBytes);
    } catch {
      buffer = undefined;
    }
  const chunks: Uint8Array[] = [];
  let length = 0;
  let overLimit = false;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (length + value.byteLength > limit) {
        overLimit = true;
        await reader.cancel();
        break;
      }
      if (buffer) buffer.set(value, length);
      else chunks.push(value);
      length += value.byteLength;
    }
  } catch (error) {
    if (signal?.aborted) throw error;
    return fail("request", `${label}读取中断，请重试。`);
  } finally {
    reader.releaseLock();
  }
  if (overLimit) return fail("integrity", `${label}字节长度不符，${tooLong}`);
  if (buffer) return length === buffer.byteLength ? buffer : buffer.subarray(0, length);
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}
