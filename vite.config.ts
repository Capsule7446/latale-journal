import { createHash } from "node:crypto";
import { createReadStream, readFileSync } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { resolve } from "node:path";
import { promisify } from "node:util";
import { gzip } from "node:zlib";
import { defineConfig, loadEnv } from "vite";
import type { Connect, Plugin } from "vite";
import react from "@vitejs/plugin-react";

const retiredDemo: Connect.NextHandleFunction = (request, response, next) => {
  if (
    new URL(request.url || "/", "http://localhost").pathname.startsWith(
      "/demo/",
    )
  ) {
    response.statusCode = 410;
    response.setHeader("Content-Type", "text/plain; charset=utf-8");
    response.setHeader("Cache-Control", "no-store");
    response.end("资料未接入");
    return;
  }
  next();
};
const rejectRetiredDemo: Plugin = {
  name: "reject-retired-demo",
  configureServer(server) {
    server.middlewares.use(retiredDemo);
  },
  configurePreviewServer(server) {
    server.middlewares.use(retiredDemo);
  },
};

const ITEMS_FILES =
  /^(?:current\.json|versions\/[a-f0-9]{64}\/(?:manifest|items)\.json)$/;
const RULES_FILES =
  /^(?:current\.json|versions\/[a-f0-9]{64}\/(?:manifest\.json|[a-z][a-zA-Z0-9]*\/[0-9]+\.json))$/;
// quests-v1 has the same layout as reading-rules-v1: pointer, manifest, numbered shards.
const QUESTS_FILES = RULES_FILES;
// icons-v1: the same pointer/manifest/numbered shards, plus content-addressed images under files/.
const ICONS_FILES =
  /^(?:current\.json|versions\/[a-f0-9]{64}\/(?:manifest\.json|[a-z][a-zA-Z0-9]*\/[0-9]+\.json)|files\/[a-f0-9]{64}\.webp)$/;

// Hash of the contract files this build bundles; same algorithm as verify-reading-version.mjs.
function readingRulesContractSha256() {
  const directory = resolve("contracts/reading-rules-v1");
  const sha = (bytes: Buffer | string) =>
    createHash("sha256").update(bytes).digest("hex");
  return sha(
    [
      "README.md", "build.mjs", "economy.mjs", "enchant.mjs", "growth.mjs",
      "read.mjs", "read.d.mts", "schema.json", "shape.mjs", "systems.mjs",
      "types.d.ts", "validate.mjs", "world.mjs",
    ]
      .sort()
      .map((file) => `${sha(readFileSync(resolve(directory, file)))}  ${file}\n`)
      .join(""),
  );
}

const gzipAsync = promisify(gzip);

/** Accept-Encoding 是否接受 gzip（`gzip` 或 `*`，且 q 不为 0）。 */
function acceptsGzip(header: string | string[] | undefined) {
  return String(header ?? "")
    .split(",")
    .some((part) => {
      const [name = "", ...params] = part.split(";").map((value) => value.trim());
      if (!["gzip", "*"].includes(name.toLowerCase())) return false;
      const q = params.find((value) => value.startsWith("q="));
      return !q || Number(q.slice(2)) > 0;
    });
}

/**
 * 压缩后的 JSON，按文件路径记住一份；大小或修改时间变了就重新压缩。道具资料 items.json 原文约
 * 88.6 MB，Chromium 的 HTTP 缓存存不下这么大的未压缩响应，压缩成约 2.7 MB 后才能命中缓存。
 */
const gzipped = new Map<string, { size: number; mtimeMs: number; body: Promise<Buffer> }>();
function gzippedFile(file: string, size: number, mtimeMs: number) {
  const cached = gzipped.get(file);
  if (cached && cached.size === size && cached.mtimeMs === mtimeMs) return cached.body;
  const body = readFile(file).then((bytes) => gzipAsync(bytes));
  gzipped.set(file, { size, mtimeMs, body });
  body.catch(() => {
    if (gzipped.get(file)?.body === body) gzipped.delete(file);
  });
  return body;
}

function staticData(
  name: string,
  directory: string,
  root: string,
  fallbackRoot: string,
  allowed: RegExp,
): Plugin {
  const prefix = new URL(root || fallbackRoot, "http://localhost").pathname.replace(
    /\/?$/,
    "/",
  );
  const serve: Connect.NextHandleFunction = (request, response, next) => {
    const pathname = new URL(request.url || "/", "http://localhost").pathname;
    if (!pathname.startsWith(prefix)) return next();
    const relative = pathname.slice(prefix.length);
    if (!allowed.test(relative)) return next();
    if (!["GET", "HEAD"].includes(request.method || "")) {
      response.statusCode = 405;
      response.end();
      return;
    }
    const file = resolve(directory, ...relative.split("/"));
    void stat(file)
      .then((info) => {
        if (!info.isFile()) throw new Error("Not a static file");
        const json = !file.endsWith(".webp");
        response.setHeader(
          "Content-Type",
          json ? "application/json; charset=utf-8" : "image/webp",
        );
        response.setHeader(
          "Cache-Control",
          relative === "current.json"
            ? "no-cache"
            : "public, max-age=31536000, immutable",
        );
        // JSON 按请求的 Accept-Encoding 压缩（图片本身已压缩，不再压）；HEAD 与 GET 发同样的头。
        if (json) {
          // 追加在已有的 Vary（开发服务的 CORS 中间件写的 Origin）后面，不覆盖它。
          const vary = response.getHeader("Vary");
          response.setHeader("Vary", vary ? `${String(vary)}, Accept-Encoding` : "Accept-Encoding");
          if (acceptsGzip(request.headers["accept-encoding"]))
            return gzippedFile(file, info.size, info.mtimeMs).then((body) => {
              response.setHeader("Content-Encoding", "gzip");
              response.setHeader("Content-Length", body.byteLength);
              response.end(request.method === "HEAD" ? undefined : body);
            });
        }
        response.setHeader("Content-Length", info.size);
        if (request.method === "HEAD") {
          response.end();
          return;
        }
        const stream = createReadStream(file);
        stream.on("error", () => response.destroy());
        response.on("close", () => stream.destroy());
        stream.pipe(response);
      })
      .catch(() => {
        for (const name of ["Content-Type", "Cache-Control", "Content-Encoding", "Content-Length"])
          response.removeHeader(name);
        response.statusCode = 404;
        response.end("Static data unavailable");
      });
  };
  return {
    name,
    configureServer(server) {
      server.middlewares.use(serve);
    },
    configurePreviewServer(server) {
      server.middlewares.use(serve);
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), [
    "VITE_ITEMS_DATA_ROOT",
    "ITEMS_STATIC_DIRECTORY",
    "VITE_RULES_DATA_ROOT",
    "RULES_STATIC_DIRECTORY",
    "VITE_QUESTS_DATA_ROOT",
    "QUESTS_STATIC_DIRECTORY",
    "VITE_ICONS_DATA_ROOT",
    "ICONS_STATIC_DIRECTORY",
  ]);
  const root = env.VITE_ITEMS_DATA_ROOT || "";
  const rulesRoot = env.VITE_RULES_DATA_ROOT || "";
  const questsRoot = env.VITE_QUESTS_DATA_ROOT || "";
  const iconsRoot = env.VITE_ICONS_DATA_ROOT || "";
  return {
    build: {
      rolldownOptions: {
        output: {
          // 第三方库分两块（版本不变时浏览器缓存可复用），应用代码一块；样式仍是一个文件。
          codeSplitting: {
            groups: [
              {
                name: "react",
                test: /[\\/]node_modules[\\/](?:react|react-dom|scheduler)[\\/]/,
              },
              {
                name: "react-aria",
                test: /[\\/]node_modules[\\/](?:react-aria|react-aria-components|react-stately|@internationalized|@react-aria|@react-stately)[\\/]/,
              },
            ],
          },
        },
      },
    },
    define: {
      __READING_RULES_CONTRACT_SHA256__: JSON.stringify(
        readingRulesContractSha256(),
      ),
    },
    plugins: [
      rejectRetiredDemo,
      react(),
      {
        name: "items-root-configuration",
        transformIndexHtml() {
          return [
            {
              tag: "meta",
              attrs: { name: "items-data-root", content: root },
              injectTo: "head",
            },
          ];
        },
      },
      {
        name: "rules-root-configuration",
        transformIndexHtml() {
          return [
            {
              tag: "meta",
              attrs: { name: "rules-data-root", content: rulesRoot },
              injectTo: "head",
            },
          ];
        },
      },
      {
        name: "quests-root-configuration",
        transformIndexHtml() {
          return [
            {
              tag: "meta",
              attrs: { name: "quests-data-root", content: questsRoot },
              injectTo: "head",
            },
          ];
        },
      },
      {
        name: "icons-root-configuration",
        transformIndexHtml() {
          return [
            {
              tag: "meta",
              attrs: { name: "icons-data-root", content: iconsRoot },
              injectTo: "head",
            },
          ];
        },
      },
      ...(env.ICONS_STATIC_DIRECTORY
        ? [
            staticData(
              "local-static-icons",
              env.ICONS_STATIC_DIRECTORY,
              iconsRoot,
              "/data/icons-v1/",
              ICONS_FILES,
            ),
          ]
        : []),
      ...(env.ITEMS_STATIC_DIRECTORY
        ? [
            staticData(
              "local-static-items",
              env.ITEMS_STATIC_DIRECTORY,
              root,
              "/data/items-v1/",
              ITEMS_FILES,
            ),
          ]
        : []),
      ...(env.RULES_STATIC_DIRECTORY
        ? [
            staticData(
              "local-static-rules",
              env.RULES_STATIC_DIRECTORY,
              rulesRoot,
              "/data/reading-rules-v1/",
              RULES_FILES,
            ),
          ]
        : []),
      ...(env.QUESTS_STATIC_DIRECTORY
        ? [
            staticData(
              "local-static-quests",
              env.QUESTS_STATIC_DIRECTORY,
              questsRoot,
              "/data/quests-v1/",
              QUESTS_FILES,
            ),
          ]
        : []),
    ],
  };
});
