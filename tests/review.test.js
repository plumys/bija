import test from "node:test";
import assert from "node:assert/strict";
import { BLACK, WHITE } from "../rules.js";
import { buildPositions } from "../kifu.js";
import { DEEP, DEFAULT_LIMITS, QUICK } from "../judge.js";
import { Review } from "../review.js";
import { EngineLost } from "../engine.js";

const kifu = {
  setup: [], komi: 6.5, rules: "korean", firstColor: BLACK,
  moves: [[3, 3], [15, 15], [15, 3], [3, 15], [9, 9], [2, 2]].map(([x, y], i) => ({ x, y, color: i % 2 ? WHITE : BLACK })),
};
const { positions } = buildPositions(kifu);
const settings = () => ({ network: "light", limits: { ...DEFAULT_LIMITS } });

function newReview() {
  const review = new Review(kifu, positions);
  review.pause = 0; // 시험에서는 쉬지 않는다
  return review;
}

// 국면마다 정해 둔 집 차이를 답하는 가짜 엔진. leads[n]은 [짧게 읽은 값, 깊이 읽은 값]
class FakeEngine {
  network = null;
  open = false;
  starts = 0;
  log = [];
  constructor(leads, fail = () => false) { Object.assign(this, { leads, fail }); }
  async start(network, onStage) {
    this.starts++;
    onStage({ stage: "download", ratio: 0.5 });
    onStage({ stage: "prepare" });
    this.network = network;
    this.backend = "webgpu";
    this.open = true;
  }
  async read(position, color, rules, visits) {
    const number = positions.indexOf(position);
    if (!this.open || this.fail(number, this)) throw new EngineLost();
    this.log.push([number, visits, color]);
    const lead = [this.leads[number]].flat();
    return { lead: visits === DEEP ? lead.at(-1) : lead[0], winRate: 0.5, visits, candidates: [] };
  }
  close() { this.open = false; }
}

test("모든 국면을 차례로 훑은 뒤 악수로 보이는 수의 앞뒤만, 손해가 큰 것부터 깊이 읽는다", async () => {
  const review = newReview();
  // 2수째(백)에서 4집, 4수째(백)에서 2집, 5수째(흑)에서 8집 손해로 보인다
  const engine = new FakeEngine([0, 0, 4, 4, 6, -2, -2]);
  let changes = 0;
  assert.equal(await review.run(engine, settings(), () => changes++), true);
  const log = engine.log.map(([number, visits]) => [number, visits]);
  assert.deepEqual(log.slice(0, 7), [0, 1, 2, 3, 4, 5, 6].map((number) => [number, QUICK]));
  assert.deepEqual(log.slice(7), [[4, DEEP], [5, DEEP], [1, DEEP], [2, DEEP]]);
  assert.deepEqual(engine.log.slice(0, 3).map(([, , color]) => color), [BLACK, WHITE, BLACK]);
  assert.deepEqual(
    review.judge(DEFAULT_LIMITS).filter((judged) => judged.grade).map(({ number, grade, checked }) => [number, grade, checked]),
    [[2, "slip", true], [4, "slip", false], [5, "mistake", true]],
  );
  assert.equal(engine.open, false, "끝나면 엔진을 닫는다");
  assert.ok(changes > 7);
});

test("깊이 읽어 보니 손해가 아니면 악수에서 빠진다", async () => {
  const review = newReview();
  const engine = new FakeEngine([0, 0, 0, 0, 0, [-7, 0], 0]);
  await review.run(engine, settings(), () => {});
  assert.deepEqual(review.judge(DEFAULT_LIMITS).filter((judged) => judged.grade), []);
  // 5수가 풀리면서 6수째가 새로 의심스러워지지 않는지까지 확인하고 끝난다
  assert.ok(review.isFinished(DEFAULT_LIMITS));
});

test("깊이 읽은 값 때문에 이웃한 수가 새로 의심스러워지면 그 수도 확인한다", async () => {
  const review = newReview();
  // 짧게 읽으면 5수째(흑)가 7집 손해로 보이지만, 깊이 읽으면 둘 다 5집 손해다
  const engine = new FakeEngine([0, 0, 0, 0, 0, [-7, -5], 0]);
  await review.run(engine, settings(), () => {});
  assert.ok(review.isFinished(DEFAULT_LIMITS));
  const suspicious = review.judge(DEFAULT_LIMITS).filter((judged) => judged.grade);
  assert.deepEqual(suspicious.map(({ number, checked }) => [number, checked]), [[5, true], [6, true]]);
});

test("멈추면 읽은 것은 남고, 다시 시작하면 이어서 읽는다", async () => {
  const review = newReview();
  const engine = new FakeEngine([0, 0, 0, 0, 0, 0, 0]);
  const done = await review.run(engine, settings(), () => { if (engine.log.length === 3) review.stop(); });
  assert.equal(done, false);
  assert.equal(review.running, false);
  assert.equal(review.unread, 4);
  assert.equal(await review.run(engine, settings(), () => {}), true);
  assert.deepEqual(engine.log.map(([number]) => number), [0, 1, 2, 3, 4, 5, 6]);
});

test("엔진이 도중에 멈추면 다시 준비해서 같은 국면부터 이어 간다", async () => {
  const review = newReview();
  const engine = new FakeEngine([0, 0, 0, 0, 0, 0, 0], (number, self) => number === 3 && self.starts === 1);
  assert.equal(await review.run(engine, settings(), () => {}), true);
  assert.equal(engine.starts, 2);
  assert.deepEqual(engine.log.map(([number]) => number), [0, 1, 2, 3, 4, 5, 6]);
});

test("엔진이 계속 멈추면 끝없이 되풀이하지 않고 알려 준다", async () => {
  const review = newReview();
  const engine = new FakeEngine([0, 0, 0, 0, 0, 0, 0], (number) => number === 3);
  await assert.rejects(review.run(engine, settings(), () => {}), EngineLost);
  assert.equal(engine.starts, 3);
  assert.equal(review.running, false);
  assert.equal(review.unread, 4);
});

test("준비하는 도중에 멈추고 새로 시작해도 앞선 작업이 새 작업을 끄지 않는다", async () => {
  const review = newReview();
  const slow = new FakeEngine([0, 0, 0, 0, 0, 0, 0]);
  let finishDownload;
  slow.start = () => new Promise((resolve) => { finishDownload = resolve; });
  const first = review.run(slow, settings(), () => {});
  review.stop();
  assert.equal(review.running, false);

  const engine = new FakeEngine([0, 0, 0, 0, 0, 0, 0]);
  const second = review.run(engine, settings(), () => {});
  finishDownload();
  assert.equal(await first, false);
  assert.equal(await second, true);
  assert.equal(engine.log.length, 7);
  assert.equal(slow.log.length, 0);
});

test("쉬는 사이에 멈추고 다시 시작해도 앞선 작업이 새로 켠 엔진을 끄지 않는다", async () => {
  const review = newReview();
  review.pause = 20;
  const engine = new FakeEngine([0, 0, 0, 0, 0, 0, 0], (number, self) => number === 3 && self.starts === 1);
  const first = review.run(engine, settings(), () => {});
  await new Promise((resolve) => setTimeout(resolve, 5)); // 3수째에서 끊겨 쉬고 있다
  assert.equal(engine.log.length, 3);
  review.stop();
  engine.read = async function (...args) {
    await new Promise((resolve) => setTimeout(resolve, 8)); // 새 작업은 앞선 작업이 깨어날 때까지 계속된다
    return FakeEngine.prototype.read.apply(this, args);
  };
  assert.equal(await review.run(engine, settings(), () => {}), true);
  assert.equal(await first, false);
  assert.equal(engine.starts, 2, "한 번 만에 끝까지 간다");
});

test("신경망을 바꾸면 처음부터 다시 읽는다", async () => {
  const review = newReview();
  const engine = new FakeEngine([0, 0, 0, 0, 0, 0, 0]);
  await review.run(engine, settings(), () => {});
  await review.run(engine, { ...settings(), network: "strong" }, () => {});
  assert.equal(engine.log.length, 14);
  assert.equal(review.network, "strong");
});

test("악수 기준을 낮추면 새로 걸린 수만 이어서 확인한다", async () => {
  const review = newReview();
  const engine = new FakeEngine([0, 0, 0, 0, 0, -3, -3]);
  const options = settings();
  await review.run(engine, options, () => {});
  assert.equal(engine.log.length, 7);
  options.limits = { slip: 2, mistake: 3, blunder: 10 };
  assert.equal(review.isFinished(options.limits), false);
  await review.run(engine, options, () => {});
  assert.deepEqual(engine.log.slice(7).map(([number, visits]) => [number, visits]), [[4, DEEP], [5, DEEP]]);
});

test("이어서 할 때 다른 신경망으로 켜지면 읽은 것을 버리지 않고 다시 켜 본다", async () => {
  const review = newReview();
  const engine = new FakeEngine([0, 0, 0, 0, 0, 0, 0], (number, self) => number === 3 && self.starts === 1);
  const start = engine.start;
  engine.start = async function (network, onStage) {
    await start.call(this, network, onStage);
    if (this.starts === 2) Object.assign(this, { network: "light", backend: "wasm" }); // 잠깐 그래픽 칩을 못 쓴다
  };
  assert.equal(await review.run(engine, { ...settings(), network: "strong" }, () => {}), true);
  assert.equal(engine.starts, 3);
  assert.equal(review.network, "strong");
  assert.deepEqual(engine.log.map(([number]) => number), [0, 1, 2, 3, 4, 5, 6]);
});

test("고른 신경망이 안 되어 작은 것으로 시작했으면, 이어서 할 때도 작은 것을 쓴다", async () => {
  const review = newReview();
  const engine = new FakeEngine([0, 0, 0, 0, 0, 0, 0]);
  const start = engine.start;
  const asked = [];
  engine.start = async function (network, onStage) {
    asked.push(network);
    await start.call(this, "light", onStage);
  };
  const options = { ...settings(), network: "strong" };
  await review.run(engine, options, () => { if (engine.log.length === 3) review.stop(); });
  assert.equal(await review.run(engine, options, () => {}), true);
  assert.deepEqual(asked, ["strong", "light"]);
  assert.equal(engine.log.length, 7);
});

test("남은 시간은 읽는 속도를 안 뒤부터 알려 준다", () => {
  const review = newReview();
  assert.equal(review.secondsLeft(DEFAULT_LIMITS), null);
  assert.equal(review.speed, null);
  review.times.quick = [5000, 200, 200]; // 첫 번째는 준비 때문에 오래 걸렸다
  assert.ok(Math.abs(review.secondsLeft(DEFAULT_LIMITS) - 7 * 0.2) < 1e-9);
  assert.equal(review.speed, QUICK / 0.2);
});
