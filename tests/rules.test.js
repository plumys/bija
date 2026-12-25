// 바둑 규칙이 맞는지 자동으로 확인한다. 실행: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { BLACK, EMPTY, SIZE, WHITE, findGroup, newPosition, playMove } from "../rules.js";

// 그림으로 국면을 만든다. X는 흑, O는 백, 점은 빈 자리. 왼쪽 위 귀에 놓인다.
function positionFrom(...rows) {
  const position = newPosition();
  rows.forEach((row, y) => {
    [...row].forEach((mark, x) => {
      position.board[y][x] = { X: BLACK, O: WHITE, ".": EMPTY }[mark];
    });
  });
  return position;
}

function play(position, x, y, color) {
  const result = playMove(position, { x, y, color });
  assert.equal(result.ok, true, `(${x}, ${y})에 둘 수 있어야 하는데 ${result.reason}`);
  return result.position;
}

function assertBoard(position, ...rows) {
  assert.deepEqual(position.board, positionFrom(...rows).board);
}

test("판 가운데 돌은 활로가 4개, 귀의 돌은 2개다", () => {
  assert.equal(findGroup(play(newPosition(), 9, 9, BLACK).board, 9, 9).liberties.length, 4);
  assert.equal(findGroup(play(newPosition(), 0, 0, BLACK).board, 0, 0).liberties.length, 2);
  assert.equal(findGroup(play(newPosition(), SIZE - 1, SIZE - 1, BLACK).board, SIZE - 1, SIZE - 1).liberties.length, 2);
});

test("이어진 돌은 한 덩어리이고, 함께 쓰는 활로는 한 번만 센다", () => {
  const group = findGroup(positionFrom("XX", "X.").board, 0, 0);
  assert.equal(group.stones.length, 3);
  assert.equal(group.liberties.length, 3);
});

test("대각선으로 놓인 돌은 이어진 것이 아니다", () => {
  assert.equal(findGroup(positionFrom("X.", ".X").board, 0, 0).stones.length, 1);
});

test("사방을 막으면 한 점을 따낸다", () => {
  const after = play(positionFrom(".X.", "XO.", ".X."), 2, 1, BLACK);
  assertBoard(after, ".X.", "X.X", ".X.");
  assert.equal(after.captured[BLACK], 1);
  assert.equal(after.captured[WHITE], 0);
});

test("여러 점을 한꺼번에 따낸다", () => {
  const after = play(positionFrom("OOX", "OX.", "..."), 0, 2, BLACK);
  assertBoard(after, "..X", ".X.", "X..");
  assert.equal(after.captured[BLACK], 3);
});

test("한 수로 떨어져 있는 두 덩어리를 따낸다", () => {
  const after = play(positionFrom("XO.OX", ".X.X."), 2, 0, BLACK);
  assertBoard(after, "X.X.X", ".X.X.");
  assert.equal(after.captured[BLACK], 2);
});

test("활로가 없는 자리에는 둘 수 없다", () => {
  const before = positionFrom(".O.", "O..");
  assert.deepEqual(playMove(before, { x: 0, y: 0, color: BLACK }), { ok: false, reason: "suicide" });
});

test("여러 점이 한꺼번에 죽는 수도 둘 수 없다", () => {
  const before = positionFrom("X.O", "OO.");
  assert.deepEqual(playMove(before, { x: 1, y: 0, color: BLACK }), { ok: false, reason: "suicide" });
});

test("활로가 없어 보여도 상대를 따내면 둘 수 있다", () => {
  const after = play(positionFrom(".OX", "OX.", "X.."), 0, 0, BLACK);
  assertBoard(after, "X.X", ".X.", "X..");
  assert.equal(after.captured[BLACK], 2);
});

test("이미 돌이 있는 자리에는 둘 수 없다", () => {
  assert.deepEqual(playMove(positionFrom("X"), { x: 0, y: 0, color: WHITE }), { ok: false, reason: "occupied" });
});

test("패는 바로 되따낼 수 없고, 다른 곳에 한 번씩 둔 뒤에는 따낼 수 있다", () => {
  const before = positionFrom(".XO.", "XO.O", ".XO.");
  const taken = play(before, 2, 1, BLACK);
  assertBoard(taken, ".XO.", "X.XO", ".XO.");
  assert.deepEqual(playMove(taken, { x: 1, y: 1, color: WHITE }), { ok: false, reason: "ko" });

  const threat = play(taken, 10, 10, WHITE);
  const answer = play(threat, 11, 10, BLACK);
  const retaken = play(answer, 1, 1, WHITE);
  assert.equal(retaken.board[1][2], EMPTY);
  assert.equal(retaken.captured[WHITE], 1);
});

test("패를 따낸 쪽은 그 자리를 이을 수 있다", () => {
  const taken = play(positionFrom(".XO.", "XO.O", ".XO."), 2, 1, BLACK);
  play(taken, 1, 1, BLACK);
});

test("환격은 패가 아니므로 바로 되따낼 수 있다", () => {
  const start = positionFrom("XO..X", "XOOOX", ".XXX.");
  const bait = play(start, 2, 0, BLACK);    // 흑이 한 점을 먹여치고
  const taken = play(bait, 3, 0, WHITE);    // 백이 따내면
  assert.equal(taken.captured[WHITE], 1);
  const after = play(taken, 2, 0, BLACK);   // 흑이 같은 자리에 두어 백 다섯 점을 따낸다
  assertBoard(after, "X.X.X", "X...X", ".XXX.");
  assert.equal(after.captured[BLACK], 5);
});

test("수를 두어도 원래 국면은 바뀌지 않는다", () => {
  const before = positionFrom(".X.", "XO.", ".X.");
  const copy = structuredClone(before);
  play(before, 2, 1, BLACK);
  assert.deepEqual(before, copy);
});
