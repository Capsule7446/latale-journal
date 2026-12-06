import { createHash } from "node:crypto";
import { createReadStream, readFileSync } from "node:fs";
import { stat } from "node:fs/promises";
import { resolve } from "node:path";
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
        response.setHeader(
          "Content-Type",
          file.endsWith(".webp") ? "image/webp" : "application/json; charset=utf-8",
        );
        response.setHeader("Content-Length", info.size);
        response.setHeader(
          "Cache-Control",
          relative === "current.json"
            ? "no-cache"
            : "public, max-age=31536000, immutable",
        );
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
