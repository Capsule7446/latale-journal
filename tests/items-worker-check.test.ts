import test from "node:test";
import assert from "node:assert/strict";
import { ITEMS_CONTRACT } from "../src/items-contract-lock.ts";
import { WORKER_CHECK_TIMEOUT_MS, workerItemsCheck } from "../src/items-worker-check.ts";
import type { CheckWorker } from "../src/items-worker-check.ts";
import { loadItemsRelease } from "../src/load-items.ts";
import { DATA_ROOT, fixtureFetcher, invalidPackage, readFixture } from "./fixture-package.ts";

/** 假 Worker：记下收到的字节和是否被 terminate；`reply` 决定收到后怎么回。 */
function fakeWorker(reply: (worker: CheckWorker) => void = () => {}) {
  const state = { posted: 0, terminated: 0 };
  const worker: CheckWorker = {
    onmessage: null,
    onerror: null,
    postMessage(message) {
      state.posted += message.byteLength;
      reply(worker);
    },
    terminate() {
      state.terminated += 1;
    },
  };
  return { worker, state };
}
const message = (data: boolean) => ({ data }) as MessageEvent<boolean>;
const bytes = () => new Uint8Array([1, 2, 3, 4]);

test("the worker's verdict decides, and the worker is terminated once it answers", async () => {
  for (const [answer, expected] of [
    [true, "valid"],
    [false, "invalid"],
  ] as const) {
    const { worker, state } = fakeWorker((self) => queueMicrotask(() => self.onmessage?.(message(answer))));
    assert.equal(await workerItemsCheck(() => worker)(bytes()), expected);
    assert.deepEqual(state, { posted: 4, terminated: 1 });
  }
});

test("a worker that cannot be created, fails to load or is cancelled leaves the check to this thread", async () => {
  assert.equal(
    workerItemsCheck(() => {
      throw new Error("no workers here");
    })(bytes()),
    undefined,
  );

  const failing = fakeWorker((self) =>
    queueMicrotask(() => self.onerror?.({ preventDefault() {} } as ErrorEvent)),
  );
  assert.equal(await workerItemsCheck(() => failing.worker)(bytes()), "unchecked");
  assert.equal(failing.state.terminated, 1);

  const controller = new AbortController();
  const silent = fakeWorker();
  const pending = workerItemsCheck(() => silent.worker)(bytes(), controller.signal);
  controller.abort();
  assert.equal(await pending, "unchecked");
  assert.equal(silent.state.terminated, 1);
});

test("a worker that never answers is terminated after the timeout and reported unchecked", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { worker, state } = fakeWorker();
  let settled: string | undefined;
  const pending = workerItemsCheck(() => worker)(bytes())!.then((result) => (settled = result));
  t.mock.timers.tick(WORKER_CHECK_TIMEOUT_MS - 1);
  await Promise.resolve();
  assert.equal(settled, undefined);
  assert.equal(state.terminated, 0);
  t.mock.timers.tick(1);
  assert.equal(await pending, "unchecked");
  assert.equal(state.terminated, 1);
  // 超时后再回报也不改结果。
  worker.onmessage?.(message(false));
  assert.equal(settled, "unchecked");
});

test("an answer in time clears the timeout", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { worker, state } = fakeWorker((self) => queueMicrotask(() => self.onmessage?.(message(true))));
  assert.equal(await workerItemsCheck(() => worker)(bytes()), "valid");
  t.mock.timers.tick(WORKER_CHECK_TIMEOUT_MS);
  assert.equal(state.terminated, 1);
});

test("loading with a worker that times out still validates on this thread", async () => {
  const fixture = readFixture();
  const hung = () => fakeWorker().worker;
  const load = (files: Map<string, Buffer>) =>
    loadItemsRelease({
      root: DATA_ROOT,
      contract: ITEMS_CONTRACT,
      fetcher: fixtureFetcher(files),
      checkItems: workerItemsCheck(hung, 5),
    });
  assert.deepEqual((await load(fixture.files)).items, fixture.document.items);
  const broken = invalidPackage(fixture, (document) => {
    document.items.reverse();
  });
  await assert.rejects(load(broken), {
    code: "document",
    message: "资料不符合 items-v1 格式，未展示该资料包。",
  });
});
