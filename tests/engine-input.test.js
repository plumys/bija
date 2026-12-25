import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { BLACK, WHITE, newPosition, playMove } from "../rules.js";
import { engineInput, gameRules } from "../engine-input.js";
import { NETWORKS, readPoint } from "../engine.js";

const kifu = (changes) => ({ komi: null, rules: null, setup: [], firstColor: BLACK, ...changes });
const play = (moves) => moves.reduce((position, [x, y, color]) => playMove(position, { x, y, color }).position, newPosition());
const korean = { rules: "korean", komi: 6.5 };

test("덤과 규칙이 없으면 흔한 값으로 짐작한다", () => {
  assert.deepEqual(gameRules(kifu({})), { rules: "korean", komi: 6.5, guessed: true });
  assert.deepEqual(gameRules(kifu({ rules: "chinese" })), { rules: "chinese", komi: 7.5, guessed: true });
  assert.deepEqual(gameRules(kifu({ rules: "AGA" })), { rules: "chinese", komi: 7.5, guessed: true });
  assert.deepEqual(gameRules(kifu({ rules: "japanese", komi: 0 })), { rules: "japanese", komi: 0, guessed: false });
});

test("접바둑은 덤이 없으면 반 집으로 보고, 중국룰은 놓은 돌만큼 백에게 더한다", () => {
  const setup = [[3, 3], [15, 15], [3, 15]].map(([x, y]) => ({ x, y, color: BLACK }));
  assert.equal(gameRules(kifu({ setup, firstColor: WHITE })).komi, 0.5);
  assert.equal(gameRules(kifu({ setup, firstColor: WHITE, komi: 0, rules: "chinese" })).komi, 3);
});

test("바둑판과 차례를 엔진의 말로 바꾼다", () => {
  const input = engineInput(play([[3, 15, BLACK], [16, 2, WHITE]]), BLACK, korean);
  assert.equal(input.board[15][3], "black");
  assert.equal(input.board[2][16], "white");
  assert.equal(input.board[0][0], null);
  assert.equal(input.currentPlayer, "black");
  assert.equal(input.koPoint, undefined);
  assert.equal(input.komi, 6.5);
});

test("집으로 세는 규칙에서는 따낸 돌만큼 덤을 맞춘다", () => {
  // 흑이 귀에서 백 한 점을 따냈다
  const position = play([[0, 1, BLACK], [0, 0, WHITE], [1, 0, BLACK]]);
  assert.equal(position.captured[BLACK], 1);
  assert.equal(engineInput(position, WHITE, korean).komi, 5.5);
  assert.equal(engineInput(position, WHITE, { rules: "chinese", komi: 7.5 }).komi, 7.5);
});

test("패로 바로 둘 수 없는 자리를 알려 준다", () => {
  const position = play([
    [1, 0, BLACK], [2, 0, WHITE], [0, 1, BLACK], [3, 1, WHITE], [1, 2, BLACK], [2, 2, WHITE],
    [2, 1, BLACK], [1, 1, WHITE], // 백이 따내면서 패가 된다
  ]);
  assert.deepEqual(position.ko, { x: 2, y: 1, color: BLACK });
  assert.equal(engineInput(position, BLACK, korean).koPoint, 1 * 19 + 2);
});

test("엔진이 부르는 자리 이름을 읽는다", () => {
  assert.deepEqual(readPoint("A19"), { x: 0, y: 0 });
  assert.deepEqual(readPoint("J1"), { x: 8, y: 18 }); // I는 쓰지 않는다
  assert.deepEqual(readPoint("pass"), { pass: true });
});

test("신경망 파일의 크기가 적어 둔 값과 같다", () => {
  for (const { file, size } of Object.values(NETWORKS)) {
    assert.equal(fs.statSync(new URL(`../engine/models/${file}`, import.meta.url)).size, size);
  }
});
