import test from "node:test";
import assert from "node:assert/strict";
import { BLACK, SIZE, WHITE, newPosition, playMove } from "../rules.js";
import { findReasons, markLand, zoneOf } from "../reasons.js";

// 그림으로 국면을 만든다. X는 흑, O는 백. 왼쪽 위 귀에 놓인다
function positionFrom(...rows) {
  const position = newPosition();
  rows.forEach((row, y) => [...row].forEach((mark, x) => { position.board[y][x] = { X: BLACK, O: WHITE, ".": 0 }[mark]; }));
  return position;
}

function play(position, color, ...points) {
  const moves = points.map(([x, y], i) => ({ x, y, color: i % 2 === 0 ? color : 3 - color }));
  const positions = [position];
  for (const move of moves) positions.push(playMove(positions.at(-1), move).position);
  return { moves, positions };
}

// 백이 move에 둔 것이 악수였다. 더 좋은 수순은 백 better, 악수 다음은 흑 worse
function mistake(before, [x, y], better, worse) {
  const after = playMove(before, { x, y, color: WHITE }).position;
  return { before, after, study: { kind: "bad", played: "worse", better: play(before, WHITE, ...better), worse: play(after, BLACK, ...worse) } };
}

// 백이 move에 둔 것이 좋은 수였다. 그 수 다음은 흑 better, 다른 곳에 두면 백 worse
function find(before, [x, y], better, worse) {
  const after = playMove(before, { x, y, color: WHITE }).position;
  return { before, after, study: { kind: "good", played: "better", better: play(after, BLACK, ...better), worse: play(before, WHITE, ...worse) } };
}

const reasonsOf = (scene, owners = null) => findReasons({ ...scene, owners });

// 자리마다 누구 땅인지. 부른 순서대로 덮어쓴다: [값, x 시작, x 끝, y 시작, y 끝]
function land(...boxes) {
  const owners = new Float32Array(SIZE * SIZE);
  for (const [value, x1, x2, y1, y2] of boxes) for (let y = y1; y <= y2; y++) for (let x = x1; x <= x2; x++) owners[y * SIZE + x] = value;
  return owners;
}

const named = (stones) => stones.map(({ x, y }) => `${x},${y}`).sort().join(" ");

const cornered = positionFrom(
  ".....",
  ".XX..",
  ".XOOO",
  "..O..",
);

test("바둑판을 아홉 곳으로 나누어 부른다", () => {
  assert.equal(zoneOf([{ x: 1, y: 2 }, { x: 3, y: 4 }]), "좌상귀");
  assert.equal(zoneOf([{ x: 9, y: 17 }]), "하변");
  assert.equal(zoneOf([{ x: 17, y: 9 }]), "우변");
  assert.equal(zoneOf([{ x: 9, y: 9 }]), "중앙");
});

test("더 좋은 수순이면 잡히는데 실전에서는 사는 상대 돌을 찾는다", () => {
  const scene = mistake(cornered, [15, 15], [[1, 0]], [[1, 0]]);
  const { areas, shared } = reasonsOf(scene, { better: land([-0.9, 0, 4, 0, 3]), worse: land([0.9, 0, 3, 0, 2], [-0.9, 2, 4, 2, 3]) });
  assert.equal(shared, true, "두 그림의 1이 같은 자리다");
  assert.equal(reasonsOf(mistake(cornered, [15, 15], [[9, 9], [1, 0]], [[1, 0]])).same, true, "상대의 다음 수가 같다");
  assert.equal(areas.length, 1);
  assert.equal(areas[0].zone, "좌상귀");
  assert.deepEqual(areas[0].near, { better: true, worse: true });
  // 흑 석 점: 백 쪽에서 보면 0.9(내 땅)에서 -0.9(상대 땅)로 바뀐다
  const { color, stones, zone, better, worse } = areas[0].group;
  assert.deepEqual([color, named(stones), zone], [BLACK, "1,1 1,2 2,1", "좌상귀"]);
  assert.ok(better > 0.8 && worse < -0.8);
});

test("살고 죽는 돌이 있으면 조금 위태로워진 돌은 함께 세지 않는다", () => {
  const position = positionFrom(
    "...O.",
    ".....",
    "...O.",
  );
  // 백 두 점 가운데 위쪽 한 점은 잡히고, 아래쪽 한 점은 위태로워지기만 한다
  const after = playMove(position, { x: 15, y: 15, color: BLACK }).position;
  const study = { kind: "bad", played: "worse", better: play(position, BLACK, [3, 1]), worse: play(after, WHITE, [3, 1]) };
  const owners = { better: land([0.9, 0, 5, 0, 1], [0.2, 0, 5, 2, 3]), worse: land([-0.9, 0, 5, 0, 3]) };
  const groupOf = () => reasonsOf({ before: position, after, study }, owners).areas[0].group;
  assert.deepEqual([groupOf().color, named(groupOf().stones)], [WHITE, "3,0"]);
  owners.better = land([0.2, 0, 5, 0, 3]);
  assert.equal(named(groupOf().stones), "3,0 3,2", "모두 위태로워지기만 하면 함께 센다");
});

test("악수로 이미 따낸 돌은 생사를 따지지 않는다", () => {
  const position = positionFrom(
    ".XXO",
    "OOO.",
  );
  // 백이 흑 두 점을 따낸 것이 악수이고, 흑이 그 안에 두어 귀를 되찾는다
  const scene = mistake(position, [0, 0], [[9, 9]], [[1, 0]]);
  const { areas: [area] } = reasonsOf(scene, { better: land([-0.9, 0, 5, 0, 5], [-0.9, 9, 9, 9, 9]), worse: land([0.9, 0, 5, 0, 5]) });
  assert.deepEqual([area.group.color, named(area.group.stones)], [WHITE, "0,1 1,1 2,1 3,0"]);
});

test("실전이 오히려 나은 곳은 음수로, 조금 바뀐 곳과 수순에서 먼 곳은 가려낸다", () => {
  const scene = mistake(newPosition(), [15, 15], [[3, 3]], [[9, 3]]);
  const { areas } = reasonsOf(scene, {
    better: land([-0.8, 1, 4, 1, 4], [0.9, 12, 17, 12, 17], [0.3, 0, 18, 8, 9]),
    worse: land([-0.1, 1, 4, 1, 4]),
  });
  assert.deepEqual(areas.map(({ zone, near, gain }) => [zone, near.better, near.worse, gain > 0]), [
    ["우하귀", false, false, false],
    ["좌상귀", true, false, true],
  ]);
  assert.equal(areas[1].group, null);
  assert.ok(Math.abs(areas[1].land.better - 0.8) < 0.01 && Math.abs(areas[1].land.worse - 0.1) < 0.01);
});

test("두 그림에 모두 나오는 수의 둘레는 1이나 악수와 가까울 때만 다룬다", () => {
  const zones = (better, worse) => reasonsOf(mistake(newPosition(), [9, 9], better, worse), {
    better: land([-0.8, 1, 4, 1, 4], [-0.8, 13, 16, 13, 16]), worse: land(),
  }).areas.map(({ zone }) => zone).sort();
  assert.deepEqual(zones([[15, 15]], [[3, 3]]), ["우하귀", "좌상귀"]);
  assert.deepEqual(zones([[15, 15], [3, 3], [2, 4]], [[3, 3]]), ["우하귀"], "상대는 어느 쪽이든 좌상귀에 둔다");
  assert.deepEqual(zones([[15, 15], [16, 3], [15, 4]], [[3, 3], [15, 15]]), ["좌상귀"], "나는 어느 쪽이든 우하귀에 둔다");
  assert.deepEqual(zones([[3, 4], [3, 3], [2, 4]], [[3, 3]]), ["좌상귀"], "1이 가까이 있으면 1 덕분일 수 있다");
});

test("단수에 몰린 돌을 살리지 않아 바로 따먹혔으면 그 돌들을 찾는다", () => {
  const position = positionFrom(
    "..X..",
    ".XOX.",
    ".XOX.",
    ".....",
  );
  const reasons = reasonsOf(mistake(position, [15, 15], [[2, 3], [2, 4], [1, 3]], [[2, 3]]));
  assert.equal(named(reasons.rescue), "2,1 2,2");
  assert.deepEqual([named(reasons.taken.better), named(reasons.taken.worse)], ["", "2,1 2,2"]);
  assert.deepEqual([reasons.wasted, reasons.areas], [null, null], "땅을 모르면 규칙으로 아는 것만 말한다");
  assert.deepEqual(reasonsOf(mistake(position, [15, 15], [[2, 3]], [[9, 9]])).rescue, [], "상대가 바로 따내지 않으면 까닭이 아니다");
});

test("1이 바로 따내는 돌만 찾는다", () => {
  const position = positionFrom(
    ".XXO",
    "OOO.",
  );
  const taken = (...better) => named(reasonsOf(mistake(position, [15, 15], better, [])).taken.better);
  assert.equal(taken([0, 0], [9, 9]), "1,0 2,0");
  assert.equal(taken([9, 9], [9, 10], [0, 0]), "", "나중에 따내는 것은 1의 까닭이 아니다");
  assert.equal(taken(), "", "좋은 수순이 없을 수도 있다");
});

test("이미 정해진 곳에 둔 수를 알아본다", () => {
  const position = positionFrom(
    "XXXX.",
    "XOOX.",
    "X..X.",
    "XXXX.",
  );
  const reasonOf = (bad, better, value) => reasonsOf(mistake(position, bad, [better], [[17, 3]]), { better: land([value, 0, 4, 0, 4]), worse: land([value, 0, 4, 0, 4]) }).wasted;
  assert.equal(reasonOf([1, 2], [15, 15], 0.95), "dead", "잡힌 돌을 움직였다");
  assert.equal(reasonOf([4, 3], [15, 15], 0.95), "theirs");
  assert.equal(reasonOf([4, 3], [15, 15], -0.95), "mine");
  assert.equal(reasonOf([4, 3], [15, 15], -0.5), null, "아직 정해지지 않았다");
  assert.equal(reasonOf([4, 3], [5, 5], -0.95), null, "좋은 수순이 그 둘레를 둔 덕분일 수 있다");
});

test("주인이 뚜렷한 자리만 표시하고, 살아 있는 돌과 번호가 있는 돌에는 겹쳐 그리지 않는다", () => {
  const scene = mistake(cornered, [15, 15], [[1, 0], [0, 0]], [[1, 0]]);
  const { study } = scene;
  const owners = { better: land([-0.9, 0, 4, 0, 3]), worse: land([0.9, 0, 3, 0, 1], [0.2, 0, 1, 2, 2]) };
  const { areas } = reasonsOf(scene, owners);
  const marks = (name) => markLand(study[name], owners[name], areas).map(({ x, y, color }) => `${x},${y},${color}`);
  const better = marks("better");
  assert.ok(better.includes(`1,1,${WHITE}`), "잡힌 흑돌 위에는 백 땅이라고 표시한다");
  assert.ok(better.includes(`2,0,${WHITE}`), "빈자리");
  assert.ok(!better.includes(`1,0,${WHITE}`), "번호가 있는 제 편 돌");
  assert.ok(!better.includes(`0,0,${WHITE}`), "번호가 있는 잡힌 돌");
  const worse = marks("worse");
  assert.ok(worse.includes(`2,0,${BLACK}`) && !worse.includes(`1,1,${BLACK}`), "살아 있는 돌은 뺀다");
  assert.ok(!worse.some((mark) => mark.startsWith("0,2")), "아직 누구 땅도 아닌 자리");
  assert.deepEqual(markLand(study.worse, land([0.9, 0, 2, 0, 0]), areas), [], "너무 적으면 표시하지 않는다");
});

// ───── 좋은 수. 그 수를 둔 쪽이 나은 그림이고, 다른 곳에 둔 쪽이 못한 그림이다 ─────

test("좋은 수로 잡은 돌을, 다른 곳에 두면 사는 돌로 찾는다", () => {
  const scene = find(cornered, [1, 0], [[9, 9]], [[15, 15], [1, 0]]);
  const { areas, shared, same, wasted } = reasonsOf(scene, { better: land([-0.9, 0, 4, 0, 3]), worse: land([0.9, 0, 3, 0, 2], [-0.9, 2, 4, 2, 3]) });
  assert.deepEqual([shared, same, wasted], [true, false, null], "다른 곳에 두면 상대가 바로 그 자리에 둔다");
  assert.equal(areas.length, 1);
  const { color, stones, better, worse } = areas[0].group;
  assert.deepEqual([color, named(stones)], [BLACK, "1,1 1,2 2,1"]);
  assert.ok(better > 0.8 && worse < -0.8);
  assert.deepEqual(areas[0].near, { better: true, worse: true }, "상대가 손을 돌려도 좋은 수를 둔 자리와는 가깝다");
});

test("좋은 수가 바로 따내거나 살린 돌을 찾는다", () => {
  const corner = positionFrom(
    ".XXO",
    "OOO.",
  );
  assert.equal(named(reasonsOf(find(corner, [0, 0], [[9, 9]], [[15, 15]])).taken.better), "1,0 2,0");
  const caught = positionFrom(
    "..X..",
    ".XOX.",
    ".XOX.",
    ".....",
  );
  const { rescue, taken } = reasonsOf(find(caught, [2, 3], [[2, 4]], [[15, 15], [2, 3]]));
  assert.deepEqual([named(rescue), named(taken.worse)], ["2,1 2,2", "2,1 2,2"]);
  assert.deepEqual(reasonsOf(find(caught, [2, 3], [[2, 4]], [])).rescue, [], "다른 곳에 두는 그림이 없으면 따먹히는 돌도 없다");
});

test("좋은 수의 두 그림에 모두 나오는 수의 둘레는, 그 수나 다른 곳의 첫 수와 가까울 때만 다룬다", () => {
  const zones = (better, worse) => reasonsOf(find(newPosition(), [9, 9], better, worse), {
    better: land([-0.8, 1, 4, 1, 4], [-0.8, 13, 16, 13, 16]), worse: land(),
  }).areas.map(({ zone }) => zone).sort();
  assert.deepEqual(zones([[3, 3]], [[15, 15]]), ["우하귀", "좌상귀"]);
  assert.deepEqual(zones([[3, 3]], [[15, 15], [3, 3]]), ["우하귀"], "상대는 어느 쪽이든 좌상귀에 둔다");
});
