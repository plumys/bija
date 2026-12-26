import test from "node:test";
import assert from "node:assert/strict";
import { BLACK, WHITE } from "../rules.js";
import { buildPositions } from "../kifu.js";
import { DEFAULT_LIMITS, DEFAULT_VISITS as DEEP, QUICK, quickOf } from "../judge.js";
import { EngineChanged, Review } from "../review.js";
import { EngineLost } from "../engine.js";

const kifu = {
  setup: [], komi: 6.5, rules: "korean", firstColor: BLACK,
  moves: [[3, 3], [15, 15], [15, 3], [3, 15], [9, 9], [2, 2]].map(([x, y], i) => ({ x, y, color: i % 2 ? WHITE : BLACK })),
};
const { positions } = buildPositions(kifu);
const settings = () => ({ network: "light", visits: DEEP, limits: { ...DEFAULT_LIMITS } });

function newReview() {
  const review = new Review(kifu, positions);
  review.pause = 0; // 시험에서는 쉬지 않는다
  return review;
}

// 국면마다 정해 둔 집 차이를 답하는 가짜 엔진. leads[n]은 [짧게 읽은 값, 깊이 읽은 값]
// 땅은 어느 국면을 몇 번 읽은 것인지 알아볼 수 있게 첫 두 자리에 번호와 횟수를 백분의 일로 적는다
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
    const owners = Float32Array.from({ length: 361 }, (_, i) => [number / 100, visits / 100][i] ?? 0);
    return { lead: visits === DEEP ? lead.at(-1) : lead[0], winRate: 0.5, visits, candidates: [], owners };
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
  options.limits = { ...DEFAULT_LIMITS, mistake: 3 };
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

// 후보와 땅까지 답하는 엔진. 흑에게는 (15, 9), 백에게는 (3, 9)를 첫 번째로 권한다
class TeachingEngine extends FakeEngine {
  ends = []; // 참고도의 끝을 읽은 기록
  async read(position, color, rules, visits, options) {
    if (!positions.includes(position)) {
      if (!this.open || this.fail("end", this)) throw new EngineLost();
      this.ends.push({ position, color, visits });
      return { owners: [this.ends.length] };
    }
    const reading = await super.read(position, color, rules, visits);
    const best = color === BLACK ? { x: 15, y: 9 } : { x: 3, y: 9 };
    return { ...reading, candidates: [{ ...best, lead: 0, prior: 0.5, line: [best, { x: best.x, y: 11 }, { pass: true }] }] };
  }
}

test("다시 확인한 뒤에 악수마다 두 참고도의 끝에서 누구 땅이 될지 읽어 둔다", async () => {
  const review = newReview();
  const engine = new TeachingEngine([0, 0, 0, 0, 0, -7, -7]); // 5수째(흑)가 7집 손해
  const phases = [];
  await review.run(engine, settings(), () => phases.push(review.phase));
  assert.deepEqual([...new Set(phases)], ["prepare", "download", "scan", "check", "study", null]);
  assert.deepEqual([...review.owners], [[5, { better: [1], worse: [2] }]]);
  const [better, worse] = engine.ends;
  assert.equal(better.position.board[9][9], 0, "더 좋은 수순은 악수를 두기 전부터");
  assert.deepEqual([better.position.board[9][15], better.position.board[11][15], better.color], [BLACK, WHITE, BLACK]);
  assert.equal(worse.position.board[9][9], BLACK, "나쁜 까닭은 악수를 둔 뒤부터");
  assert.deepEqual([worse.position.board[9][3], worse.position.board[11][3], worse.color], [WHITE, BLACK, WHITE]);
  assert.equal(better.visits, QUICK);
  assert.ok(review.isFinished(DEFAULT_LIMITS));
});

test("참고도를 준비하다 멈추거나 엔진이 끊기면 그 악수부터 다시 준비한다", async () => {
  const review = newReview();
  const engine = new TeachingEngine([0, -7, 0, -7, -7, -7, -7], (number, self) => number === "end" && self.starts === 1 && self.ends.length === 3);
  await review.run(engine, settings(), () => {});
  assert.equal(engine.starts, 2);
  assert.equal(engine.ends.length, 1 + 2 * review.owners.size);
  const all = [...review.owners.keys()];

  const again = newReview();
  const patient = new TeachingEngine([0, -7, 0, -7, -7, -7, -7]);
  const read = patient.read;
  patient.read = async function (...args) {
    const reading = await read.apply(this, args);
    if (this.ends.length === 3 && this.starts === 1) again.stop();
    return reading;
  };
  assert.equal(await again.run(patient, settings(), () => {}), false);
  assert.equal(again.owners.size, 1);
  assert.equal(again.isFinished(DEFAULT_LIMITS), false);
  assert.equal(await again.run(patient, settings(), () => {}), true);
  assert.deepEqual([...again.owners.keys()], all);
});

test("기준을 낮추면 새로 악수가 된 수의 참고도만 더 준비하고, 신경망을 바꾸면 모두 새로 한다", async () => {
  const review = newReview();
  const engine = new TeachingEngine([0, 0, 0, 0, 0, -4.5, -4.5]);
  const options = settings();
  await review.run(engine, options, () => {});
  assert.equal(engine.ends.length, 0, "4.5집은 확인만 하고 악수는 아니다");
  options.limits = { ...DEFAULT_LIMITS, mistake: 4 };
  assert.deepEqual([review.toCheck(options.limits), review.toStudy(options.limits)], [[], [5]]);
  const reads = engine.log.length;
  await review.run(engine, options, () => {});
  assert.equal(engine.log.length, reads, "읽은 국면은 다시 읽지 않는다");
  assert.deepEqual([...review.owners.keys()], [5]);
  await review.run(engine, { ...options, network: "strong" }, () => {});
  assert.deepEqual(review.owners.get(5), { better: [3], worse: [4] });
});

// 가짜 엔진이 땅에 적어 둔 [국면의 번호, 읽은 횟수]
const landMark = (land) => land && [...land.owners.slice(0, 2)];

test("국면을 읽을 때마다 땅도 적어 두고, 집 차이는 분석에서 읽은 것을 쓴다", async () => {
  const review = newReview();
  assert.equal(review.landAt(0), null);
  await review.run(new FakeEngine([0, 0, 0, 0, 0, [-7, -6], -6]), settings(), () => {});
  assert.deepEqual(review.lands.map(landMark), [[0, QUICK], [1, QUICK], [2, QUICK], [3, QUICK], [4, DEEP], [5, DEEP], [6, QUICK]]);
  assert.equal(review.landAt(5).lead, -6);
  assert.equal("owners" in review.readings[5], false, "땅은 한 곳에만 적는다");
});

test("분석하다가도 계가나 질문하기가 부탁한 국면부터 읽어 준다. 분석은 하던 순서대로 이어 간다", async () => {
  const review = newReview();
  const engine = new FakeEngine([1, 1, 1, 1, 1, 1, 1]);
  const wishes = [];
  const answers = [];
  const wishFor = (number, visits) => ({ position: positions[number], color: BLACK, visits, onAnswer: (answer) => { answers.push(answer); wishes.shift(); } });
  review.nextWish = () => wishes[0] ?? null;
  const phases = [];
  await review.run(engine, settings(), () => {
    phases.push(review.phase);
    if (engine.log.length === 1 && answers.length === 0) wishes[0] = wishFor(5, QUICK); // 1을 읽을 차례에 5수를 부탁했다
    if (engine.log.length === 3) {
      assert.equal(review.unread, 5, "부탁받아 읽은 것은 분석에 넣지 않는다");
      assert.equal(landMark(review.landAt(5)), null);
    }
  });
  assert.deepEqual(engine.log.map(([number]) => number), [0, 5, 1, 2, 3, 4, 5, 6]);
  assert.deepEqual([answers.length, answers[0].lead, answers[0].owners.length], [1, 1, 361]);
  assert.deepEqual([...new Set(phases)], ["prepare", "download", "scan", null]);
  assert.ok(review.isFinished(DEFAULT_LIMITS));
});

test("답을 보고 이어서 낸 부탁도 분석보다 먼저 읽는다. 분석이 다 끝났어도 남은 부탁은 들어준다", async () => {
  const review = newReview();
  const engine = new FakeEngine([1, 1, 1, 1, 1, 1, 1]);
  let wish = null;
  const askTwice = (first, second) => {
    const next = (number, after) => { wish = { position: positions[number], color: BLACK, visits: DEEP, onAnswer: () => { wish = null; Promise.resolve().then(after); } }; };
    next(first, () => next(second, () => {}));
  };
  review.nextWish = () => wish;
  let step = 0;
  await review.run(engine, settings(), () => {
    if (step === 0 && engine.log.length === 2) { step = 1; askTwice(6, 5); }
    if (step === 1 && review.unread === 1) { step = 2; askTwice(3, 2); }
  });
  assert.deepEqual(engine.log.map(([number, visits]) => [number, visits]), [
    [0, QUICK], [1, QUICK], [6, DEEP], [5, DEEP], [2, QUICK], [3, QUICK], [4, QUICK], [5, QUICK], [3, DEEP], [2, DEEP], [6, QUICK],
  ]);
});

test("땅이 없는 예전 분석도 되살린다. 분석은 다 한 것으로 본다", async () => {
  const review = newReview();
  await review.run(new FakeEngine([0, 0, 0, 0, 0, 0, 0]), settings(), () => {});
  const { lands, ...old } = kept(review);
  assert.equal(lands.length, 7);
  const again = newReview();
  assert.equal(again.restore(old), true);
  assert.equal(again.progress(DEFAULT_LIMITS), "done");
  assert.equal(again.landAt(3), null);
  // 계가하면서 읽은 땅은 함께 보관된다
  again.lands[3] = review.lands[3];
  const last = newReview();
  last.restore(kept(again));
  assert.deepEqual(last.lands.map(landMark), [null, null, null, [3, QUICK], null, null, null]);
});

test("남은 시간은 읽는 속도를 안 뒤부터 알려 준다", () => {
  const review = newReview();
  assert.equal(review.secondsLeft(DEFAULT_LIMITS), null);
  assert.equal(review.speed, null);
  review.visits = DEEP;
  review.times.quick = [5000, 200, 200]; // 첫 번째는 준비 때문에 오래 걸렸다
  assert.ok(Math.abs(review.secondsLeft(DEFAULT_LIMITS) - 7 * 0.2) < 1e-9);
  assert.equal(review.speed, QUICK / 0.2);
});

// 보관함에 넣었다 꺼낸 것처럼 똑같이 베낀다
const kept = (review) => structuredClone(review.save());

test("꺼내 둔 분석을 되살리면 멈춘 곳부터 이어서 읽는다", async () => {
  const review = newReview();
  assert.equal(review.save(), null, "읽은 것이 없으면 꺼낼 것도 없다");
  assert.equal(review.progress(DEFAULT_LIMITS), "none");
  const engine = new TeachingEngine([0, 0, 0, 0, 0, -7, -7]);
  await review.run(engine, settings(), () => { if (engine.log.length === 4) review.stop(); });
  assert.equal(review.progress(DEFAULT_LIMITS), "part");

  const again = newReview();
  assert.equal(again.restore(kept(review)), true);
  assert.equal(again.unread, 3);
  assert.equal(again.elapsed, review.elapsed);
  assert.equal(await again.run(engine, settings(), () => {}), true);
  assert.deepEqual(engine.log.slice(0, 7).map(([number]) => number), [0, 1, 2, 3, 4, 5, 6]);
  assert.equal(again.progress(DEFAULT_LIMITS), "done");

  const last = newReview();
  last.restore(kept(again));
  assert.equal(last.progress(DEFAULT_LIMITS), "done");
  assert.deepEqual(last.owners, again.owners);
  assert.deepEqual(last.judge(DEFAULT_LIMITS), again.judge(DEFAULT_LIMITS));
});

test("꺼내 둔 뒤에 더 읽어도 꺼낸 것은 달라지지 않는다", async () => {
  const review = newReview();
  const engine = new FakeEngine([0, 0, 0, 0, 0, 0, 0]);
  let saved = null;
  await review.run(engine, settings(), () => { if (engine.log.length === 3) saved ??= review.save(); });
  assert.equal(review.unread, 0);
  assert.equal(saved.readings.filter(Boolean).length, 3);
});

test("모양이나 수가 다른 분석은 되살리지 않는다", async () => {
  const review = newReview();
  await review.run(new FakeEngine([0, 0, 0, 0, 0, 0, 0]), settings(), () => {});
  const saved = kept(review);
  for (const wrong of [null, undefined, { ...saved, version: 0 }, { ...saved, readings: saved.readings.slice(1) }]) {
    const again = newReview();
    assert.equal(again.restore(wrong), false);
    assert.equal(again.started, false);
  }
});

test("앞에서 쓰던 그래픽 칩을 계속 쓸 수 없으면 그렇다고 알리고, 버리기로 하면 처음부터 다시 읽는다", async () => {
  const review = newReview();
  const engine = new FakeEngine([0, 0, 0, 0, 0, 0, 0]);
  await review.run(engine, settings(), () => { if (engine.log.length === 3) review.stop(); });
  const start = engine.start;
  engine.start = async function (...args) {
    await start.apply(this, args);
    this.backend = "wasm";
  };
  await assert.rejects(review.run(engine, settings(), () => {}), EngineChanged);
  assert.equal(review.unread, 4, "읽은 것은 아직 남아 있다");
  review.reset();
  assert.equal(await review.run(engine, settings(), () => {}), true);
  assert.deepEqual([engine.log.length, review.backend], [3 + 7, "wasm"]);
});

test("CPU로 읽던 것은 그래픽 칩으로 이어서 읽는다", async () => {
  const review = newReview();
  const engine = new FakeEngine([0, 0, 0, 0, 0, 0, 0]);
  const start = engine.start;
  engine.start = async function (...args) {
    await start.apply(this, args);
    if (this.starts === 1) this.backend = "wasm";
  };
  await review.run(engine, settings(), () => { if (engine.log.length === 3) review.stop(); });
  assert.equal(await review.run(engine, settings(), () => {}), true);
  assert.deepEqual([engine.log.length, review.backend], [7, "webgpu"]);
});

// ───── 수읽기 횟수 ─────

test("고른 횟수만큼 깊이 읽고, 훑을 때는 그 6분의 1쯤 읽는다", async () => {
  const review = newReview();
  const engine = new FakeEngine([0, 0, 0, 0, 0, -8, -8]);
  await review.run(engine, { ...settings(), visits: 800 }, () => {});
  assert.deepEqual([...new Set(engine.log.map(([, visits]) => visits))], [128, 800]);
  assert.deepEqual([review.visits, quickOf(800), quickOf(50)], [800, 128, QUICK]);
});

test("횟수를 줄이면 남은 것만 줄여서 읽고, 늘리면 처음부터 다시 읽는다", async () => {
  const review = newReview();
  const engine = new FakeEngine([0, 0, 0, 0, 0, 0, 0]);
  await review.run(engine, { ...settings(), visits: 400 }, () => { if (engine.log.length === 3) review.stop(); });
  const less = { ...settings(), visits: 200 };
  assert.equal(review.isOutdated(less), false);
  await review.run(engine, less, () => {});
  assert.deepEqual(engine.log.map(([number, visits]) => [number, visits]), [[0, 64], [1, 64], [2, 64], [3, 32], [4, 32], [5, 32], [6, 32]]);
  assert.equal(review.visits, 200);

  const more = { ...settings(), visits: 1600 };
  assert.equal(review.isOutdated(more), true);
  assert.equal(review.isOutdated({ ...less, network: "strong" }), true);
  await review.run(engine, more, () => {});
  assert.deepEqual(engine.log.slice(7).map(([number, visits]) => [number, visits]), [0, 1, 2, 3, 4, 5, 6].map((number) => [number, 256]));
});

test("횟수를 고를 수 없던 때의 분석은 100번 읽은 것으로 본다", async () => {
  const review = newReview();
  await review.run(new FakeEngine([0, 0, 0, 0, 0, 0, 0]), settings(), () => {});
  const { visits, others, ...old } = kept(review);
  assert.deepEqual([visits, others], [DEEP, new Map()]);
  const again = newReview();
  assert.equal(again.restore(old), true);
  assert.deepEqual([again.visits, again.others], [100, new Map()]);
  assert.deepEqual([again.isOutdated({ network: "light", visits: 50 }), again.isOutdated({ network: "light", visits: 200 })], [false, true]);
});

// ───── 좋은 수 ─────

// 5수째(흑 (9, 9))는 엔진도 첫 번째로 꼽는 수다. 다른 곳은 (15, 9)이고 짧게 읽으면 3집 손해로 보인다
class PraisingEngine extends FakeEngine {
  others = []; // 기보에 없는 국면을 읽은 기록
  constructor(rival) { super([1, 1, 1, 1, 1, 1, 1]); this.rival = rival; }
  async read(position, color, rules, visits) {
    if (positions.includes(position)) {
      const reading = await super.read(position, color, rules, visits);
      const at = (x, y, lead, prior) => ({ x, y, lead, prior, line: [{ x, y }, { x, y: y + 1 }] });
      return { ...reading, candidates: positions.indexOf(position) === 4 ? [at(9, 9, 1, 0.4), at(15, 9, -2, 0.3)] : [at(9, 11, 1, 0.9)] };
    }
    this.others.push({ position, color, visits });
    return { lead: this.rival, winRate: 0.5, visits, candidates: [{ x: 14, y: 9, line: [{ x: 14, y: 9 }] }], owners: [this.others.length] };
  }
}

test("좋은 수는 다른 곳에 두었을 때부터 깊이 읽어 보고, 두 그림의 끝을 읽는다", async () => {
  const review = newReview();
  const engine = new PraisingEngine(-3);
  const phases = [];
  await review.run(engine, settings(), () => phases.push(review.phase));
  assert.deepEqual([...new Set(phases)], ["prepare", "download", "scan", "check", "study", null]);
  const [other, better, worse] = engine.others;
  assert.equal(engine.others.length, 3);
  assert.deepEqual([other.position.board[9][15], other.position.board[9][9], other.color, other.visits], [BLACK, 0, WHITE, DEEP]);
  assert.deepEqual([better.position.board[9][9], better.position.board[11][9], better.visits], [BLACK, WHITE, QUICK], "좋은 까닭은 그 수를 둔 뒤부터");
  assert.deepEqual([worse.position.board[9][15], worse.position.board[9][14], worse.position.board[9][9]], [BLACK, WHITE, 0], "다른 곳에 두는 그림");
  assert.deepEqual(review.others.get(5), { x: 15, y: 9, lead: -3, winRate: 0.5, line: [{ x: 15, y: 9 }, { x: 14, y: 9 }] });
  assert.deepEqual([...review.owners], [[5, { better: [2], worse: [3] }]]);
  const [good] = review.judge(DEFAULT_LIMITS).filter(({ grade }) => grade === "good");
  assert.deepEqual([good.number, good.gain, good.checked], [5, 4, true]);
  const scene = review.sceneOf(good);
  assert.deepEqual([scene.before, scene.after, scene.other.lead, scene.owners.better], [positions[4], positions[5], -3, [2]]);
  assert.ok(review.isFinished(DEFAULT_LIMITS));
});

test("깊이 읽어 보니 다른 곳도 괜찮았으면 좋은 수에서 빠진다", async () => {
  const review = newReview();
  const engine = new PraisingEngine(0.5);
  await review.run(engine, settings(), () => {});
  assert.equal(engine.others.length, 1, "참고도는 준비하지 않는다");
  assert.deepEqual(review.judge(DEFAULT_LIMITS).filter(({ grade }) => grade), []);
  assert.ok(review.isFinished(DEFAULT_LIMITS));
  const again = newReview();
  again.restore(kept(review));
  assert.ok(again.isFinished(DEFAULT_LIMITS), "꺼내 와도 다시 읽지 않는다");
});

test("악수의 참고도를 먼저, 좋은 수의 참고도를 나중에 준비한다", () => {
  const review = newReview();
  const at = (x, y, lead, prior = 0.3) => ({ x, y, lead, prior, line: [{ x, y }] });
  const reading = (lead, ...candidates) => ({ lead, winRate: 0.5, visits: DEEP, deep: true, candidates });
  review.readings = [
    reading(0, at(3, 3, 0), at(9, 9, -5)), reading(0, at(15, 15, 0, 0.95)), reading(0, at(15, 3, 0, 0.95)), reading(0, at(3, 15, 0, 0.95)),
    reading(0, at(15, 9, 0)), reading(-8, at(2, 2, -8, 0.95)), reading(-8, at(9, 11, -8)),
  ];
  assert.deepEqual(review.toStudy(DEFAULT_LIMITS), [5, 1]);
  assert.equal(review.sceneOf(review.judge(DEFAULT_LIMITS)[4]).other, null, "악수는 엔진의 추천과 견준다");
});
