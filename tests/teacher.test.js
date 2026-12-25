import test from "node:test";
import assert from "node:assert/strict";
import { BLACK, WHITE } from "../rules.js";
import { countText, explain } from "../teacher.js";

const nothing = { taken: { better: [], worse: [] }, rescue: [], shared: false, same: false, wasted: null, areas: [] };
const near = { better: true, worse: true };
const area = (changes) => ({ points: [], zone: "우하귀", gain: 10, near, group: null, land: { better: 0, worse: 0 }, ...changes });
const stones = (count) => Array.from({ length: count }, (_, x) => ({ x, y: 18 }));
const group = (color, count, better, worse) => ({ color, stones: stones(count), zone: "하변", better, worse });

// 백이 6집 손해를 본 악수. 백이 8집 앞서다가 2집 앞서게 되었다
function say({ bad = { x: 9, y: 9 }, best = { x: 9, y: 13 }, answer = { x: 3, y: 3 }, reasons = {}, leads = { before: -8, after: -2 }, next = null, waiting = false, ...item } = {}) {
  const study = { better: { moves: best ? [best] : [] }, worse: { moves: answer ? [answer] : [] } };
  const { better, worse } = explain({
    item: { move: { ...bad, color: WHITE }, loss: 6, checked: true, ...item },
    study, reasons: { ...nothing, ...reasons }, leads, next, missed: 2, waiting,
  });
  return {
    better: better.text, worse: worse.text,
    areas: { better: better.areas, worse: worse.areas }, marked: { better: better.stones.length, worse: worse.stones.length },
  };
}

test("돌을 우리말로 센다", () => {
  const expected = { 1: "한 점", 2: "두 점", 3: "석 점", 4: "넉 점", 5: "다섯 점", 10: "열 점", 13: "열세 점", 20: "스무 점", 21: "21점" };
  for (const count in expected) assert.equal(countText(Number(count)), expected[count]);
});

test("실전의 수와 얼마나 떨어져 있는지에 따라 말이 달라진다", () => {
  assert.match(say({ best: { x: 10, y: 10 } }).better, /^백은 실전의 ×와 가까운 1로 두는 게 좋았어요\./);
  assert.match(say({ best: { x: 9, y: 13 } }).better, /^백은 실전의 × 대신 1로 두는 게 좋았어요\./);
  assert.match(say({ best: { x: 9, y: 15 } }).better, /^백은 실전의 ×보다 1이 더 급했어요\./);
  assert.match(say({ best: null }).better, /^여기서는 한 수 쉬는 편이 나았어요\. 이렇게 두었으면/);
  assert.match(say({ bad: { pass: true } }).better, /^백은 쉬지 말고 1로 두는 게 좋았어요\./);
  assert.match(say({ answer: null }).worse, /^흑이 따로 받지 않아도 손해예요\./);
});

test("돌의 생사가 달라지면 그것을 까닭으로 든다", () => {
  const check = ([color, count, ...lives], better, worse) => {
    const text = say({ reasons: { areas: [area({ group: group(color, count, ...lives) })] } });
    assert.ok(text.better.includes(better), text.better);
    assert.ok(text.worse.startsWith(`흑이 1로 두면 ${worse}`), text.worse);
    assert.deepEqual(text.marked, { better: count, worse: count }, "설명에서 △라고 부른 돌들을 알려 준다");
  };
  check([WHITE, 6, 0.9, -0.9], "하변 백△ 여섯 점을 살릴 수 있었어요.", "하변 백△ 여섯 점이 잡혀요.");
  check([WHITE, 3, 0.9, 0.1], "하변 백△ 석 점이 안전해요.", "하변 백△ 석 점이 위태로워져요.");
  check([WHITE, 3, 0.1, -0.8], "하변 백△ 석 점이 쉽게 잡히지 않아요.", "하변 백△ 석 점이 잡혀요.");
  check([BLACK, 4, 0.8, -0.9], "하변 흑△ 넉 점을 잡을 수 있었어요.", "하변 흑△ 넉 점이 살아요.");
  check([BLACK, 10, -0.3, -0.9], "하변 흑△ 열 점을 위태롭게 만들 수 있었어요.", "하변 흑△ 열 점이 안전해져요.");
  check([BLACK, 2, 0.4, -0.3], "하변 흑△ 두 점을 잡을 수 있었어요.", "하변 흑△ 두 점이 쉽게 잡히지 않아요.");
});

test("돌이 한 점뿐이거나 없으면 집이 어떻게 달라지는지 말한다", () => {
  const check = (better, worse, first, second) => {
    const text = say({ reasons: { areas: [area({ group: group(WHITE, 1, 0.9, -0.9), land: { better, worse } })] } });
    assert.ok(text.better.includes(first), text.better);
    assert.ok(text.worse.startsWith(`흑이 1로 두면 ${second}`), text.worse);
    assert.deepEqual(text.marked, { better: 0, worse: 0 });
  };
  check(0.8, -0.8, "우하귀가 백집이 돼요.", "우하귀가 흑집이 돼요.");
  check(0.1, -0.8, "우하귀가 흑집이 되는 것을 막아요.", "우하귀가 흑집이 돼요.");
  check(0.8, 0, "우하귀가 백집이 돼요.", "우하귀의 백집이 깨져요.");
  check(0.9, 0.3, "우하귀가 백집이 돼요.", "우하귀의 백집이 줄어요.");
});

test("그 참고도의 돌에서 멀거나, 손해에 견주어 작은 곳은 까닭으로 들지 않는다", () => {
  const land = { better: 0.8, worse: -0.8 };
  const far = say({ reasons: { areas: [area({ land, near: { better: false, worse: true } })] } });
  assert.ok(!far.better.includes("우하귀") && far.worse.includes("우하귀"));
  const small = say({ reasons: { areas: [area({ land, gain: 2 })] } });
  assert.match(small.better, /한 곳을 짚어 말하기는 어려워요/);
  assert.match(small.worse, /^흑은 1로 두는 게 가장 좋아요\./);
  assert.deepEqual(small.areas, { better: [], worse: [] });
});

test("좋은 수순에서 상대도 크게 얻는 곳이 있으면 숨기지 않는다", () => {
  const areas = [area({ gain: 20, land: { better: 0.8, worse: -0.8 } }), area({ gain: -7, zone: "우변" })];
  const text = say({ reasons: { areas } });
  assert.match(text.better, /우하귀가 백집이 돼요\. 대신 우변에서는 흑도 얻는 것이 있어요\./);
  assert.deepEqual(text.areas, { better: areas, worse: [areas[0]] }, "설명에서 말한 곳을 알려 준다");
});

test("따내거나 단수에서 살리는 수는 규칙으로 확실히 아는 까닭이다", () => {
  const taking = (better, worse, reasons = {}) => say({ reasons: { taken: { better: stones(better), worse: stones(worse) }, ...reasons } });
  const rescue = taking(0, 2, { rescue: stones(2) });
  assert.match(rescue.better, /1은 단수에 몰린 백△ 두 점을 살리는 수예요\./);
  assert.match(rescue.worse, /^흑이 1로 백△ 두 점을 바로 따내요\./);
  assert.deepEqual(rescue.marked, { better: 2, worse: 2 });
  assert.match(taking(3, 0).better, /흑△ 석 점을 바로 따낼 수 있었어요\./);
  assert.match(taking(0, 1).worse, /^흑이 1로 백△ 한 점을 바로 따내요\./);
  assert.match(taking(3, 0, { areas: null }).better, /흑△ 석 점을 바로 따낼 수 있었어요\./, "누구 땅인지 몰라도 말할 수 있다");
  // 한 점을 따내는 것은 더 큰 까닭이 있으면 말하지 않는다
  const areas = [area({ group: group(WHITE, 6, 0.9, -0.9) })];
  assert.match(taking(0, 1, { areas }).worse, /백△ 여섯 점이 잡혀요/);
  assert.deepEqual(taking(0, 2, { areas }).areas.worse, areas, "따내는 돌이 있는 곳의 땅도 함께 표시한다");
});

test("이미 정해진 곳에 두었거나 서로 급한 자리였으면 알려 준다", () => {
  const dead = say({ reasons: { wasted: "dead" } });
  assert.match(dead.better, /이미 잡힌 돌은 그대로 두고 큰 곳에 먼저 두는 게 좋아요\./);
  assert.match(dead.worse, /이미 잡힌 백돌을 움직여서 얻은 것이 없어요\./);
  assert.match(say({ reasons: { wasted: "mine" } }).worse, /이미 백집인 곳에 두어서/);
  assert.match(say({ reasons: { wasted: "theirs" } }).better, /이미 흑집인 곳보다 아직 정해지지 않은 곳이 먼저예요\./);
  const shared = say({ reasons: { shared: true } });
  assert.match(shared.better, /흑도 백도 먼저 두고 싶은 급한 자리예요\./);
  assert.match(shared.worse, /1은 백이 먼저 두었어야 할 자리예요\./);
});

test("상대의 다음 수가 어느 쪽이든 같으면 1과 실전의 수의 크기를 견준 것이라고 말한다", () => {
  assert.match(say({ reasons: { same: true } }).better, /×에 두든 1에 두든 흑의 다음 수는 2로 같아요\. 그렇다면 더 큰 1이 먼저예요\./);
});

test("실전에서 상대가 그 자리를 찾았는지 알려 준다", () => {
  const next = (x, y, loss) => say({ next: { move: { x, y, color: BLACK }, loss } }).worse;
  assert.match(next(3, 3, 0), /실전에서도 흑이 1 자리에 두었어요\./);
  assert.match(next(4, 4, 3), /실전에서는 흑도 이 자리를 놓쳤어요\./);
  assert.ok(!next(4, 4, 0.5).includes("실전에서"), "다른 좋은 수를 두었으면 말하지 않는다");
  assert.match(say({ next: { move: { pass: true, color: BLACK }, loss: 9 } }).worse, /놓쳤어요/);
});

test("형세가 어떻게 바뀌었는지로 마무리한다", () => {
  const check = (before, after, better, worse) => {
    const text = say({ leads: { before, after } });
    assert.ok(text.better.endsWith(better), text.better);
    assert.ok(text.worse.endsWith(worse), text.worse);
  };
  check(-8, -2, "이렇게 두었으면 백이 8.0집 앞섰어요.", "백이 앞서던 차이가 8.0집에서 2.0집으로 줄어요.");
  check(-6, 0.2, "이렇게 두었으면 백이 6.0집 앞섰어요.", "백이 6.0집 앞서던 판이 팽팽해져요.");
  check(-3, 3, "이렇게 두었으면 백이 3.0집 앞섰어요.", "형세가 뒤집혀서 이제 흑이 3.0집 앞서요.");
  check(0.1, 6.1, "이렇게 두었으면 팽팽한 형세였어요.", "팽팽하던 판에서 흑이 6.1집 앞서게 돼요.");
  check(4, 10, "이렇게 두었으면 뒤진 차이가 4.0집에 그쳤어요.", "백이 뒤진 차이가 4.0집에서 10.0집으로 벌어져요.");
});

test("빠르게만 읽은 수는 틀릴 수도 있다고 말하고, 까닭을 모르면 짚기 어렵다고 말한다", () => {
  const quick = say({ checked: false, reasons: { areas: null } });
  assert.match(quick.better, /빠르게 읽고 찾은 수순이라 틀릴 수도 있어요\.$/);
  assert.match(quick.worse, /빠르게 읽고 찾은 수순이라 틀릴 수도 있어요\.$/);
  assert.ok(!quick.better.includes("짚어"));
  assert.match(say().better, /한 곳을 짚어 말하기는 어려워요\. 수순을 넘기며 두 그림을 견주어 보세요\./);
  assert.match(say({ waiting: true, reasons: { areas: null } }).better, /분석을 마치면 까닭도 찾아볼 수 있어요\.$/);
});
