// 분석과 따로, 지금 필요한 국면을 그때그때 읽는 일을 확인한다. 실행: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { BLACK } from "../rules.js";
import { EngineLost, isDownloaded } from "../engine.js";
import { NotDownloaded, Reader } from "../reader.js";

const rules = { rules: "korean", komi: 6.5 };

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
  async read(position, color, given, visits, options) {
    assert.deepEqual([given, options], [rules, { owners: true }]);
    await null;
    if (!this.open || this.fail(position, this)) throw new EngineLost();
    this.reads.push([position, visits]);
    return { lead: position, owners: new Float32Array(361) };
  }
  close() {
    this.open = false;
    this.closes++;
  }
}

// 부탁할 것들을 앞에서부터 하나씩 내놓는다. 국면 대신 번호를 넣어 둔다
function newDesk(engine, ...numbers) {
  const reader = new Reader(engine);
  reader.pause = 0; // 시험에서는 쉬지 않는다
  const wishes = numbers.map((number) => wishFor(number));
  const answers = [];
  function wishFor(position, network = "strong", visits = 16) {
    return { position, color: BLACK, rules, visits, network, onAnswer: ({ lead }) => { answers.push(lead); wishes.shift(); } };
  }
  const run = (options) => reader.run(() => wishes[0] ?? null, { mayDownload: true, onChange() {}, ...options });
  return { reader, wishes, answers, wishFor, run };
}

test("부탁이 없어질 때까지 읽고, 켜 둔 엔진으로 다음 부탁도 읽는다", async () => {
  const engine = new FakeEngine();
  const { reader, wishes, answers, wishFor, run } = newDesk(engine, 4, 5);
  const stages = [];
  await run({ onChange: () => stages.push(reader.stage) });
  assert.deepEqual(answers, [4, 5]);
  assert.deepEqual([...new Set(stages)], ["prepare", "download", "read", null]);
  assert.deepEqual([engine.starts, engine.open, reader.job], [["strong"], true, null]);
  wishes.push(wishFor(6, "strong", 100));
  await run();
  assert.deepEqual([engine.starts, engine.reads], [["strong"], [[4, 16], [5, 16], [6, 100]]]);
  // 신경망을 바꾸면 다시 켠다
  wishes.push(wishFor(7, "light"));
  await run();
  assert.deepEqual([engine.starts, reader.network], [["strong", "light"], "light"]);
  reader.close();
  assert.deepEqual([engine.open, reader.network], [false, null]);
});

test("엔진을 켜거나 읽는 사이에 부탁이 바뀌면 마지막 부탁만 읽는다", async () => {
  const engine = new FakeEngine();
  const { reader, wishes, answers, wishFor, run } = newDesk(engine, 0);
  const first = run();
  for (const number of [1, 7]) wishes[0] = wishFor(number);
  await first;
  assert.deepEqual(answers, [7]);

  wishes.push(wishFor(2));
  let turned = false;
  await run({ onChange: () => {
    if (reader.stage !== "read" || turned) return;
    turned = true;
    queueMicrotask(() => { for (const number of [3, 4, 5]) wishes[1] = wishFor(number); }); // 2를 읽는 동안 5까지 넘겼다
  } });
  assert.deepEqual(answers, [7, 2, 5]);
});

test("답을 본 쪽이 조금 늦게 다음 부탁을 내도 이어서 읽는다", async () => {
  const engine = new FakeEngine();
  const { wishes, answers, wishFor, run } = newDesk(engine);
  const asked = async () => {
    for (const number of [1, 2, 3]) {
      await new Promise((resolve) => {
        const wish = wishFor(number);
        const { onAnswer } = wish;
        wish.onAnswer = (answer) => { onAnswer(answer); resolve(); };
        wishes.push(wish);
      });
    }
  };
  const done = asked();
  await run();
  await done;
  assert.deepEqual([answers, engine.starts.length], [[1, 2, 3], 1]);
});

test("엔진을 켜는 사이에 부탁이 사라지면 읽지 않고 끝난다", async () => {
  const engine = new FakeEngine();
  const { reader, wishes, run } = newDesk(engine, 3);
  const running = run();
  wishes.length = 0;
  await running;
  assert.deepEqual([engine.reads, engine.open, reader.job, reader.stage], [[], true, null, null]);
});

test("엔진이 멈추면 다시 켜서 읽고, 자꾸 멈추면 끄고 알려 준다", async () => {
  const engine = new FakeEngine((_, self) => self.starts.length < 3);
  const { answers, run } = newDesk(engine, 1);
  await run();
  assert.deepEqual([engine.starts.length, answers], [3, [1]]);

  const broken = new FakeEngine(() => true);
  const giving = newDesk(broken, 2);
  await assert.rejects(giving.run(), EngineLost);
  assert.deepEqual([broken.starts.length, broken.open, giving.reader.job, giving.reader.stage, giving.reader.network], [3, false, null, null, null]);
});

test("도중에 끄면 읽은 것을 버리고, 끈 뒤에는 아무것도 알리지 않는다", async () => {
  for (const stage of ["prepare", "download", "read"]) {
    const engine = new FakeEngine();
    const { reader, answers, run } = newDesk(engine, 3);
    let late = 0;
    await run({ onChange: () => { if (!reader.job) late++; if (reader.stage === stage) reader.close(); } });
    assert.deepEqual([answers, reader.job, reader.stage, engine.closes, late], [[], null, null, 1, 0], stage);
  }
});

test("끄자마자 새로 시작해도 앞선 일이 새 일을 끝내지 않는다", async () => {
  const engine = new FakeEngine();
  const { reader, wishes, answers, wishFor, run } = newDesk(engine, 3);
  const first = run();
  reader.close();
  wishes[0] = wishFor(8);
  const second = run();
  await Promise.all([first, second]);
  assert.deepEqual([answers, reader.job, reader.network], [[8], null, "strong"]);
});

test("신경망이 기기에 없으면 물어보기 전에는 내려받지 않는다", async () => {
  const engine = new FakeEngine();
  const { reader, answers, run } = newDesk(engine, 5);
  await assert.rejects(run({ mayDownload: false }), (error) => error instanceof NotDownloaded && error.network === "strong");
  assert.deepEqual([engine.starts, reader.job], [[], null]);
  globalThis.caches = { open: async () => ({ match: async (address) => address.includes("b10c384") }) };
  try {
    await run({ mayDownload: false });
    assert.deepEqual([engine.starts, answers], [["strong"], [5]]);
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
  new Reader(engine).close();
  assert.equal(engine.closes, 0);
});
