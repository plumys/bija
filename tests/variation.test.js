import test from "node:test";
import assert from "node:assert/strict";
import { BLACK, WHITE } from "../rules.js";
import { buildPositions } from "../kifu.js";
import { makeStudy } from "../variation.js";

const at = (x, y) => ({ x, y });
const kifu = (...moves) => ({ setup: [], firstColor: BLACK, moves: moves.map(([x, y], i) => ({ x, y, color: i % 2 ? WHITE : BLACK })) });
const reading = (...line) => ({ candidates: [{ line }] });
const places = ({ moves }) => moves.map(({ x, y }) => [x, y]);

// 흑 1, 백 2를 둔 뒤 흑의 3이 악수다
const { positions } = buildPositions(kifu([3, 3], [15, 15], [9, 9]));
const [before, after] = positions.slice(2);
const study = (better, worse) => makeStudy({ before, after, readings: { before: reading(...better), after: reading(...worse) }, kind: "bad" });
// 그 3이 좋은 수나 보통 수였다면. other는 견주어 볼 다른 곳의 수순
const praise = (kind, reply, other) => makeStudy({ before, after, readings: { before: reading(at(9, 9)), after: reading(...reply) }, kind, other: other && { line: other } });

test("좋은 수순은 악수를 두기 전부터, 나쁜 까닭은 악수를 둔 뒤부터 번갈아 둔다", () => {
  const { better, worse } = study([at(15, 3), at(16, 5), at(13, 3)], [at(3, 15), at(5, 15)]);
  assert.deepEqual(better.moves, [{ x: 15, y: 3, color: BLACK }, { x: 16, y: 5, color: WHITE }, { x: 13, y: 3, color: BLACK }]);
  assert.equal(better.positions.length, 4);
  assert.equal(better.positions[0], positions[2]);
  assert.equal(better.positions[3].board[3][13], BLACK);
  assert.equal(better.next, WHITE);
  assert.deepEqual(worse.moves.map((move) => move.color), [WHITE, BLACK]);
  assert.equal(worse.positions[0], positions[3]);
  assert.equal(worse.next, WHITE);
});

test("수순이 상관없는 먼 곳으로 옮겨 가면 거기서 끊는다", () => {
  const { better, worse } = study([at(15, 3), at(16, 5), at(10, 10), at(15, 5)], [at(3, 15), at(6, 15), at(8, 15), at(9, 15), at(5, 14)]);
  assert.deepEqual(places(better), [[15, 3], [16, 5]]);
  // 한 칸씩 이어지더라도 1번 수에서 너무 멀어지면 끊는다
  assert.deepEqual(places(worse), [[3, 15], [6, 15], [8, 15]]);
});

test("좋은 수순이 다른 곳을 교환해 두고, 상대가 노리던 급한 곳으로 가면 거기까지 보여 준다", () => {
  const { better, worse } = study([at(15, 3), at(16, 5), at(3, 14), at(5, 15), at(9, 3)], [at(3, 15), at(15, 3)]);
  assert.deepEqual(places(better), [[15, 3], [16, 5], [3, 14], [5, 15]]);
  assert.deepEqual(places(worse), [[3, 15]], "상대의 응수는 다른 곳으로 가면 끊는다");
});

test("한 수 쉬거나 둘 수 없는 수가 나오면 거기서 끊고, 열 수까지만 둔다", () => {
  const pass = { pass: true };
  assert.deepEqual(places(study([at(15, 3), pass, at(15, 5)], [pass]).better), [[15, 3]]);
  assert.deepEqual(places(study([pass], [pass]).better), []);
  assert.equal(study([pass], [pass]).better.next, BLACK);
  assert.deepEqual(places(study([at(15, 14), at(15, 15)], [pass]).better), [[15, 14]], "이미 돌이 있다");
  const long = [0, 1, 2].flatMap((row) => [0, 1, 2, 3].map((x) => at(12 + x, 2 + row)));
  assert.equal(study(long, [pass]).better.moves.length, 10);
});

test("앞뒤 국면을 읽지 않았으면 참고도를 만들지 않는다", () => {
  const known = reading(at(3, 15));
  assert.equal(makeStudy({ before, after, readings: { before: null, after: known }, kind: "bad" }), null);
  assert.equal(makeStudy({ before, after, readings: { before: { candidates: [] }, after: known }, kind: "good", other: null }), null);
});

test("좋은 수는 그 수 다음이 나은 쪽, 다른 곳에 두는 것이 못한 쪽이다", () => {
  const { played, better, worse } = praise("good", [at(10, 9), at(10, 8)], [at(15, 3), at(9, 9), at(9, 10)]);
  assert.equal(played, "better");
  assert.deepEqual([better.positions[0], worse.positions[0]], [after, before]);
  assert.deepEqual(better.moves, [{ x: 10, y: 9, color: WHITE }, { x: 10, y: 8, color: BLACK }]);
  assert.deepEqual(places(worse), [[15, 3], [9, 9], [9, 10]], "그 수를 둔 자리에서 벌어지는 일까지 보여 준다");
  assert.deepEqual([worse.moves[0].color, worse.next], [BLACK, WHITE]);
});

test("그 밖의 수는 다른 곳이 나은 쪽, 그 수 다음이 못한 쪽이다", () => {
  const { played, better, worse } = praise("fine", [at(10, 9)], [at(15, 3)]);
  assert.equal(played, "worse");
  assert.deepEqual([places(better), places(worse)], [[[15, 3]], [[10, 9]]]);
  const alone = praise("fine", [at(10, 9)], null);
  assert.deepEqual([places(alone.better), places(alone.worse)], [[], [[10, 9]]], "견줄 곳이 없을 수도 있다");
});

test("잘 둔 수에 상대가 먼 곳으로 손을 돌리면 거기까지만 보여 준다", () => {
  assert.deepEqual(places(praise("good", [at(3, 15), at(5, 15), at(3, 13)], null).better), [[3, 15]]);
  assert.deepEqual(places(praise("good", [at(12, 9), at(13, 9), at(12, 11)], null).better), [[12, 9], [13, 9], [12, 11]]);
  assert.deepEqual(places(study([at(15, 3)], [at(3, 15), at(5, 15), at(3, 13)]).worse), [[3, 15], [5, 15], [3, 13]], "악수에서는 상대가 달려간 곳이 배울 곳이다");
});
