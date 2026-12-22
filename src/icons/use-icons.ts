import { useEffect, useState } from "react";
import type { Manifest } from "../../contracts/icons-v1/types.d.ts";
import { IconsLoadError, createIconsSource } from "./load-icons.ts";
import type { FrameMissingReason, IconLookup, IconsSource, ItemMissingReason } from "./load-icons.ts";
import { ICONS_CONTRACT } from "./icons-contract-lock.ts";

/**
 * What an icon slot shows.
 * loading     request in flight
 * unconnected no icons data root configured, or a test subset that does not cover the key: 图标资料未接入
 * error       the package could not be read or failed a check: 图标读取失败 — never "no icon"
 * missing     the package says there is no image, with a reason from the fixed vocabulary
 * ok          a verified lossless WebP as an object URL, with its frame row's real size (32×32, or 54×54 for a
 *             beauty atlas cell, journal#173)
 */
export type IconView =
  | { status: "loading" | "unconnected" }
  | { status: "error"; message: string }
  | { status: "missing"; reason: ItemMissingReason | FrameMissingReason }
  | { status: "ok"; url: string; width: number; height: number };

/** Which icon a slot wants: an item by id, or a frame key (null resource id: no key can be formed). */
export type IconTarget =
  | { kind: "item"; id: number }
  | { kind: "frame"; resourceId: number | null; index: number };

export function iconsRoot() {
  return document
    .querySelector<HTMLMetaElement>('meta[name="icons-data-root"]')
    ?.content.trim();
}

const sources = new Map<string, IconsSource>();
/** One shared source (and in-memory page/image cache) per root. */
export function iconsSource(root: string) {
  const key = `${root}\n${ICONS_CONTRACT.sha256}`;
  let source = sources.get(key);
  if (!source) {
    source = createIconsSource({ root, contractSha256: ICONS_CONTRACT.sha256 });
    sources.set(key, source);
  }
  return source;
}

export const iconsErrorText = (error: unknown) =>
  error instanceof IconsLoadError ? error.message : "图标读取失败。";

const urls = new Map<string, string>();
/** Object URL for verified bytes; one per file, kept for the session (a few KB each). */
function objectUrl(file: string, bytes: Uint8Array<ArrayBuffer>) {
  let url = urls.get(file);
  if (!url) {
    url = URL.createObjectURL(new Blob([bytes], { type: "image/webp" }));
    urls.set(file, url);
  }
  return url;
}

export async function resolveIcon(source: IconsSource, target: IconTarget): Promise<IconView> {
  if (target.kind === "frame" && target.resourceId === null)
    return { status: "missing", reason: "noResource" };
  const lookup: IconLookup =
    target.kind === "item"
      ? await source.item(target.id)
      : await source.frame(target.resourceId as number, target.index);
  if (lookup.state === "uncovered") return { status: "unconnected" };
  if (lookup.state === "missing") return { status: "missing", reason: lookup.reason };
  return { status: "ok", url: objectUrl(lookup.file, lookup.bytes), width: lookup.width, height: lookup.height };
}

/**
 * 读取失败后，下一次 `online` 事件到来时加一，调用方据此重新读取；资料源已忘掉失败的读取，所以这一次
 * 真的会重新请求。每次失败只等一次 `online`：再失败就是新的失败，再等下一次联网。
 */
function useOnlineRetry(failed: boolean) {
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!failed) return;
    const onOnline = () => setAttempt((value) => value + 1);
    addEventListener("online", onOnline, { once: true });
    return () => removeEventListener("online", onOnline);
    // 重试后仍失败时 `failed` 不变，靠 `attempt` 重新挂上监听。
  }, [failed, attempt]);
  return attempt;
}

const targetKey = (target: IconTarget | null) =>
  !target
    ? ""
    : target.kind === "item"
      ? `item:${target.id}`
      : `frame:${target.resourceId}:${target.index}`;

/** `null` target (nothing to look up) stays `unconnected`. */
export function useIcon(wanted: IconTarget | null): IconView {
  const root = iconsRoot();
  // An item id that is not a positive integer cannot be a package key: nothing to look up.
  const target =
    wanted?.kind === "item" && !(Number.isSafeInteger(wanted.id) && wanted.id > 0) ? null : wanted;
  const key = targetKey(target);
  const [settled, setSettled] = useState<{ key: string; view: IconView }>();
  const attempt = useOnlineRetry(settled?.key === key && settled.view.status === "error");
  useEffect(() => {
    if (!root || !target) return;
    if (target.kind === "frame" && target.resourceId === null) return;
    let current = true;
    resolveIcon(iconsSource(root), target).then(
      (view) => current && setSettled({ key, view }),
      (error) => current && setSettled({ key, view: { status: "error", message: iconsErrorText(error) } }),
    );
    return () => {
      current = false;
    };
    // `target` is fully described by `key`.
  }, [root, key, attempt]);
  if (!root || !target) return { status: "unconnected" };
  if (target.kind === "frame" && target.resourceId === null)
    return { status: "missing", reason: "noResource" };
  return settled?.key === key ? settled.view : { status: "loading" };
}

export type IconsNotice =
  | { status: "none" }
  | { status: "ready"; manifest: Manifest }
  | { status: "error"; message: string };

/** The opened package's identity, for the page-wide candidate/test-scope notice. */
export function useIconsNotice(): IconsNotice {
  const root = iconsRoot();
  const [state, setState] = useState<IconsNotice>({ status: "none" });
  const attempt = useOnlineRetry(state.status === "error");
  useEffect(() => {
    if (!root) return;
    let current = true;
    iconsSource(root)
      .reader()
      .then(
        ({ manifest }) => current && setState({ status: "ready", manifest }),
        (error) => current && setState({ status: "error", message: iconsErrorText(error) }),
      );
    return () => {
      current = false;
    };
  }, [root, attempt]);
  return root ? state : { status: "none" };
}
