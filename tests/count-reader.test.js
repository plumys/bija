// 분석하지 않은 장면의 땅을 그때그때 읽는 일을 확인한다. 실행: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { BLACK } from "../rules.js";
import { CountReader, NotDownloaded } from "../count-reader.js";
import { EngineLost, isDownloaded } from "../engine.js";
import { QUICK } from "../judge.js";

// 국면이 열 개인 기보의 분석. 국면 대신 번호를 넣어 둔다
const newReview = () => ({
  positions: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], lands: new Array(10).fill(null), rules: { rules: "korean", komi: 6.5 }, colorAt: () => BLACK,
});

class FakeEngine {
  open = false;
  starts = [];
  reads = [];
  closes = 0;
  constructor(fail = () => false) { this.fail = fail; }
  async start(network, onStage) {
    this.starts.push(network);
    onStage({ stage: "download", ratio: 0.5 });
    await null;
    onStage({ stage: "prepare" });
    this.open = true;
  }
  async read(position, color, rules, visits, options) {
    assert.deepEqual([visits, options], [QUICK, { owners: true }]);
    await null;
    if (!this.open || this.fail(position, this)) throw new EngineLost();
    this.reads.push(position);
    return { lead: position, winRate: 0.5, visits, candidates: [], owners: new Float32Array(361) };
  }
  close() {
    this.open = false;
    this.closes++;
  }
}

function newReader(engine) {
  const reader = new CountReader(engine);
  reader.pause = 0; // 시험에서는 쉬지 않는다
  return reader;
}

const options = (changes) => ({ network: "strong", mayDownload: true, onChange() {}, onRead() {}, ...changes });

test("장면 하나를 읽고, 켜 둔 엔진으로 다음 장면을 읽는다", async () => {
  const review = newReview();
  const engine = new FakeEngine();
  const reader = newReader(engine);
  const stages = [];
  await reader.read(review, 4, options({ onChange: () => stages.push(reader.stage) }));
  assert.equal(review.lands[4].lead, 4);
  assert.deepEqual([...new Set(stages)], ["prepare", "download", "read", null]);
  assert.equal(engine.open, true);
  await reader.read(review, 5, options());
  assert.deepEqual([engine.starts, engine.reads], [["strong"], [4, 5]]);
  // 신경망을 바꾸면 다시 켠다
  await reader.read(review, 6, options({ network: "light" }));
  assert.deepEqual(engine.starts, ["strong", "light"]);
  reader.close();
  assert.equal(engine.open, false);
});

test("엔진을 켜는 동안 넘기면 마지막 장면만, 읽는 동안 넘기면 읽던 것 다음에 마지막 장면만 읽는다", async () => {
  const review = newReview();
  const engine = new FakeEngine();
  const reader = newReader(engine);
  const first = reader.read(review, 0, options());
  for (const number of [1, 7]) reader.job.number = number;
  await first;
  assert.deepEqual(engine.reads, [7]);

  let done = 0;
  const onChange = () => { if (reader.stage === "read") for (const number of [3, 4, 5]) queueMicrotask(() => { if (reader.job) reader.job.number = number; }); };
  await reader.read(review, 2, options({ onChange, onRead: () => done++ }));
  assert.deepEqual([engine.reads, done], [[7, 2, 5], 2]);
});

test("엔진이 멈추면 다시 켜서 읽고, 자꾸 멈추면 끄고 알려 준다", async () => {
  const review = newReview();
  const engine = new FakeEngine((_, self) => self.starts.length < 3);
  const reader = newReader(engine);
  await reader.read(review, 1, options());
  assert.deepEqual([engine.starts.length, engine.reads], [3, [1]]);

  const broken = new FakeEngine(() => true);
  const giving = newReader(broken);
  await assert.rejects(giving.read(review, 2, options()), EngineLost);
  assert.deepEqual([broken.starts.length, broken.open, giving.job, giving.stage], [3, false, null, null]);
});

test("도중에 끄면 읽은 것을 버리고, 끈 뒤에는 아무것도 알리지 않는다", async () => {
  for (const stage of ["prepare", "download", "read"]) {
    const review = newReview();
    const engine = new FakeEngine();
    const reader = newReader(engine);
    let late = 0;
    const count = () => { if (!reader.job) late++; };
    await reader.read(review, 3, options({ onRead: count, onChange: () => { count(); if (reader.stage === stage) reader.close(); } }));
    assert.deepEqual([review.lands[3], reader.job, reader.stage, engine.closes, late], [null, null, null, 1, 0], stage);
  }
});

test("신경망이 기기에 없으면 물어보기 전에는 내려받지 않는다", async () => {
  const review = newReview();
  const engine = new FakeEngine();
  const reader = newReader(engine);
  await assert.rejects(reader.read(review, 0, options({ mayDownload: false })), NotDownloaded);
  assert.deepEqual([engine.starts, reader.job], [[], null]);
  globalThis.caches = { open: async () => ({ match: async (address) => address.includes("b10c384") }) };
  try {
    await reader.read(review, 0, options({ mayDownload: false }));
    assert.deepEqual(engine.starts, ["strong"]);
  } finally {
    delete globalThis.caches;
  }
});

test("그래픽 칩이 없는 기기에서는 작은 신경망만 있으면 된다", async () => {
  const gpu = Object.getOwnPropertyDescriptor(navigator, "gpu");
  let adapter = null;
  Object.defineProperty(navigator, "gpu", { value: { requestAdapter: async () => adapter }, configurable: true });
  let kept = "b10c128";
  globalThis.caches = { open: async () => ({ match: async (address) => address.includes(kept) }) };
  try {
    assert.deepEqual([await isDownloaded("strong"), await isDownloaded("light")], [true, true]);
    adapter = {};
    assert.deepEqual([await isDownloaded("strong"), await isDownloaded("light")], [false, true]);
    kept = "b10c384";
    adapter = null; // 큰 신경망이 있으면 그래픽 칩을 잠깐 못 쓰는 때에도 묻지 않는다
    assert.deepEqual([await isDownloaded("strong"), await isDownloaded("light")], [true, false]);
  } finally {
    delete globalThis.caches;
    if (gpu) Object.defineProperty(navigator, "gpu", gpu);
    else delete navigator.gpu;
  }
});

test("분석이 쓰고 있는 엔진은 끄지 않는다", () => {
  const engine = new FakeEngine();
  newReader(engine).close();
  assert.equal(engine.closes, 0);
});
