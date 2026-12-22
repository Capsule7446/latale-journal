// Generated from model.mjs by build.mjs. Do not edit.
export type FrameKey = { "resourceId": number; "index": number };
export type BeautyColorKey = { "styleId": number; "slot": number };
export type Frame = { "state": "ok"; "file": string; "width": 32; "height": 32 } | { "state": "ok"; "file": string; "width": 54; "height": 54 } | { "state": "missing"; "reason": "noResource" | "notConfigured" | "noAtlas" | "badIndex" | "blank" | "undecodable" };
export type BeautyColorFrame = { "state": "ok"; "file": string; "width": 54; "height": 54 } | { "state": "missing"; "reason": "unsupportedPart" | "noStyleIcon" | "unknownBatch" | "noBase" | "noAppearance" | "noEntry" | "ambiguousEntry" | "frameCountMismatch" | "noTexture" | "selfCheckFailed" };
export type ItemIcon = { "state": "frame"; "resourceId": number; "index": number } | { "state": "missing"; "reason": "noResource" | "notConfigured" };
export type Stats = { "items": { "total": number; "frame": number; "noResource": number; "notConfigured": number }; "frames": { "total": number; "ok": number; "missing": { "noResource": number; "notConfigured": number; "noAtlas": number; "badIndex": number; "blank": number; "undecodable": number } }; "images": { "count": number; "bytes": number }; "beautyColors": { "total": number; "ok": number; "missing": { "unsupportedPart": number; "noStyleIcon": number; "unknownBatch": number; "noBase": number; "noAppearance": number; "noEntry": number; "ambiguousEntry": number; "frameCountMismatch": number; "noTexture": number; "selfCheckFailed": number } } };
export type Manifest = { "formatVersion": "icons-v1"; "dataVersion": string; "gameVersion": "11.2.1.1"; "kind": "workspace-candidate" | "versioned-export"; "scope": "full-public" | "producer-test-subset"; "databaseSha256": string; "archiveSha256": string; "contractSha256": string; "contractCommit": null | string; "producerSha256": string; "producerCommit": null | string; "collections": { "beautyColorIcons": { "count": number; "parts": Array<{ "path": string; "bytes": number; "sha256": string; "count": number; "first": BeautyColorKey; "last": BeautyColorKey }> }; "frames": { "count": number; "parts": Array<{ "path": string; "bytes": number; "sha256": string; "count": number; "first": FrameKey; "last": FrameKey }> }; "images": { "count": number; "parts": Array<{ "path": string; "bytes": number; "sha256": string; "count": number; "first": string; "last": string }> }; "itemIcons": { "count": number; "parts": Array<{ "path": string; "bytes": number; "sha256": string; "count": number; "first": number; "last": number }> } }; "stats": Stats };
export type Pointer = { "formatVersion": "icons-v1"; "dataVersion": string; "manifest": { "path": string; "bytes": number; "sha256": string } };
export type BeautyColorIconsRow = { "styleId": number; "slot": number; "frame": BeautyColorFrame };
export type FramesRow = { "resourceId": number; "index": number; "frame": Frame };
export type ImagesRow = { "pixelSha256": string; "bytes": number; "sha256": string };
export type ItemIconsRow = { "id": number; "icon": ItemIcon };
export interface CollectionRows {
  beautyColorIcons: BeautyColorIconsRow;
  frames: FramesRow;
  images: ImagesRow;
  itemIcons: ItemIconsRow;
}
export type Shard<K extends keyof CollectionRows> = { formatVersion: 'icons-v1'; collection: K; rows: Array<CollectionRows[K]> };
export type ShardKeys = { beautyColorIcons: BeautyColorKey; frames: FrameKey; images: string; itemIcons: number };
