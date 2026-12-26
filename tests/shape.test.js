// 돌의 모양만 보고 어떤 수인지 알아보는 일을 확인한다. 실행: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { BLACK, WHITE, newPosition } from "../rules.js";
import { shapeOf } from "../shape.js";

// 그림으로 국면을 만든다. X는 흑, O는 백. 왼쪽 위 귀에 놓인다. others는 다른 곳의 돌 [x, y, 색]
function positionFrom(rows, ...others) {
  const position = newPosition();
  rows.forEach((row, y) => [...row].forEach((mark, x) => { position.board[y][x] = { X: BLACK, O: WHITE, ".": 0 }[mark]; }));
  for (const [x, y, color] of others) position.board[y][x] = color;
  return position;
}

const black = (position, x, y) => shapeOf(position, { x, y, color: BLACK });
const named = ({ kind, stones }) => [kind, stones.map(({ x, y }) => `${x},${y}`).sort().join(" ")];

test("따내는 수, 살리는 수, 단수로 모는 수를 돌과 함께 알아본다", () => {
  const caught = positionFrom([".OO.", "OXX.", ".OO."]);
  assert.deepEqual(named(shapeOf(caught, { x: 3, y: 1, color: WHITE })), ["capture", "1,1 2,1"]);
  assert.deepEqual(named(black(caught, 3, 1)), ["save", "1,1 2,1"]);
  assert.deepEqual(named(black(positionFrom(["..X.", ".XO.", "...."]), 2, 2)), ["atari", "2,1"]);
  assert.notEqual(black(positionFrom(["....", ".XO.", "...."]), 2, 2)?.kind, "atari", "활로가 둘 남았으면 단수가 아니다");
});

test("살리려고 두었지만 여전히 단수이면 살린다고 하지 않는다", () => {
  const ladder = positionFrom([".OO.", "OX.O", ".O..", "...."]);
  assert.notEqual(black(ladder, 2, 1)?.kind, "save");
});

test("이어지는 수와 끊는 수를 알아본다", () => {
  assert.deepEqual(black(positionFrom(["....", ".X.X", "...."]), 2, 1), { kind: "connect" });
  assert.deepEqual(black(positionFrom([".....", ".O.O.", "....."]), 2, 1), { kind: "cut" });
});

test("귀에 두는 수를 알아본다", () => {
  assert.deepEqual(black(newPosition(), 3, 3), { kind: "corner" });
  assert.deepEqual(black(newPosition(), 16, 2), { kind: "corner" });
  assert.deepEqual(black(positionFrom([], [3, 3, BLACK]), 2, 5), { kind: "enclose" });
  assert.deepEqual(black(positionFrom([], [3, 3, WHITE]), 5, 2), { kind: "approach" });
  assert.deepEqual(black(positionFrom([], [3, 3, WHITE]), 2, 2), { kind: "invade" });
  assert.equal(black(positionFrom([], [15, 3, WHITE]), 3, 3).kind, "corner", "다른 귀의 돌은 상관없다");
});

test("초반의 넓은 곳과 가장자리, 가운데를 알아본다", () => {
  assert.deepEqual(black(newPosition(), 9, 2), { kind: "wide" });
  assert.deepEqual(black(newPosition(), 9, 0), { kind: "edge" });
  assert.deepEqual(black(newPosition(), 9, 9), { kind: "center" });
  const later = positionFrom(Array.from({ length: 5 }, () => "XO.XO.XO.XO."), [17, 17, WHITE]);
  assert.equal(black(later, 9, 14), null, "초반이 아니면 넓다고 하지 않는다");
});

test("둘 수 없거나 쉬는 수, 말할 것이 없는 수는 null이다", () => {
  assert.equal(shapeOf(newPosition(), { pass: true, color: BLACK }), null);
  assert.equal(shapeOf(newPosition(), undefined), null);
  assert.equal(black(positionFrom([], [3, 3, WHITE]), 3, 3), null);
  assert.equal(black(positionFrom([], [9, 9, WHITE]), 10, 10), null);
});
