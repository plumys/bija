// 기보를 바르게 읽는지 확인한다. 실행: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { BLACK, EMPTY, WHITE } from "../rules.js";
import { KifuError, buildPositions, playersText, pointsText, readKifu } from "../kifu.js";

const bytes = (text) => new TextEncoder().encode(text);
const read = (text) => readKifu(bytes(text));

test("SGF의 대국 정보와 수순을 읽는다", () => {
  const kifu = read("(;SZ[19]KM[6.5]RU[Korean]PB[김흑돌]BR[3단]PW[이백돌]RE[B+2.5]DT[2026-12-25];B[pd];W[dp];B[pp])");
  assert.deepEqual(kifu.black, { name: "김흑돌", rank: "3단" });
  assert.equal(kifu.white.name, "이백돌");
  assert.equal(kifu.komi, 6.5);
  assert.equal(kifu.rules, "korean");
  assert.equal(kifu.result, "흑 2집 반 승");
  assert.equal(kifu.date, "2026-12-25");
  assert.deepEqual(kifu.moves, [
    { x: 15, y: 3, color: BLACK },
    { x: 3, y: 15, color: WHITE },
    { x: 15, y: 15, color: BLACK },
  ]);
});

test("갈래가 있으면 실제로 둔 수순만 읽는다", () => {
  const kifu = read("(;SZ[19];B[pd](;W[dp];B[pp](;W[dd])(;W[cc]))(;W[dd];B[qq];W[ab]))");
  assert.deepEqual(kifu.moves.map(({ x, y }) => [x, y]), [[15, 3], [3, 15], [15, 15], [3, 3]]);
});

test("설명 속의 괄호와 \\]에 속지 않는다", () => {
  const kifu = read("(;C[좋은 수(;B[aa\\])입니다];B[pd]C[끝)];W[dd])");
  assert.equal(kifu.moves.length, 2);
});

test("접바둑은 돌을 미리 놓고 백부터 둔다", () => {
  const kifu = read("(;HA[2]AB[pd][dp];W[dd])");
  assert.equal(kifu.firstColor, WHITE);
  const { positions } = buildPositions(kifu);
  assert.equal(positions[0].board[3][15], BLACK);
  assert.equal(positions[1].board[3][3], WHITE);
});

test("한 수 쉬기를 읽는다", () => {
  const kifu = read("(;B[pd];W[];B[tt];W[dd])");
  assert.deepEqual(kifu.moves.map((move) => Boolean(move.pass)), [false, true, true, false]);
  assert.equal(buildPositions(kifu).positions.length, 5);
});

test("패가 있는 기보도 끝까지 읽고 따낸 돌을 센다", () => {
  // 흑이 패를 따내고, 팻감을 주고받은 뒤 백이 되따낸다
  const kifu = read("(;B[dc];W[ec];B[cd];W[fd];B[de];W[ee];B[kk];W[dd];B[ed];W[mm];B[nm];W[dd])");
  const { positions, problem } = buildPositions(kifu);
  assert.equal(problem, null);
  const last = positions[positions.length - 1];
  assert.deepEqual([last.captured[BLACK], last.captured[WHITE]], [1, 1]);
  assert.equal(last.board[3][4], EMPTY);
});

test("둘 수 없는 수가 나오면 그 앞까지만 보여 준다", () => {
  const { positions, problem } = buildPositions(read("(;B[pd];W[dd];B[dd];W[pp])"));
  assert.equal(problem, 3);
  assert.equal(positions.length, 3);
});

test("옛 한국 기보(EUC-KR)의 이름이 깨지지 않는다", () => {
  const korean = [0xc0, 0xcc, 0xc3, 0xa2, 0xc8, 0xa3]; // EUC-KR로 적은 "이창호"
  const kifu = readKifu(new Uint8Array([...bytes("(;PB["), ...korean, ...bytes("];B[pd])")]));
  assert.equal(kifu.black.name, "이창호");
});

test("덤을 여러 방식으로 적어도 같게 읽는다", () => {
  for (const [written, komi] of [["7.5", 7.5], ["375", 7.5], ["3.75", 7.5], ["650", 6.5], ["0", 0], ["", null]]) {
    assert.equal(read(`(;KM[${written}];B[pd])`).komi, komi, written);
  }
});

test("타이젬 GIB를 읽는다", () => {
  const kifu = read([
    "\\HS",
    "\\[GAMEBLACKNAME=흑번 (5단)\\]",
    "\\[GAMEWHITENAME=백번 (4단)\\]",
    "\\[GAMEINFOMAIN=GBKIND:3,GRLT:1,ZIPSU:35,DUM:0,GONGJE:65,TCNT:2\\]",
    "\\[GAMETAG=S0,R0,D0,G65,W1,Z35,T30-3-1200,\t\tC2015:08:29:22:56,\t\tI:hong,L:17\\]",
    "\\HE", "\\GS", "2 1 0", "119 0 &4",
    "INI 0 1 0 &4 ",
    "STO 0 2 1 15 3 ",
    "STO 0 3 2 3 15 ",
    "\\GE",
  ].join("\r\n"));
  assert.deepEqual(kifu.black, { name: "흑번", rank: "5단" });
  assert.equal(kifu.komi, 6.5);
  assert.equal(kifu.result, "백 3집 반 승");
  assert.equal(kifu.date, "2015-08-29");
  assert.deepEqual(kifu.moves, [{ x: 15, y: 3, color: BLACK }, { x: 3, y: 15, color: WHITE }]);
});

test("GIB의 접바둑 돌을 놓는다", () => {
  const kifu = read("\\[GAMEBLACKNAME=흑\\]\nINI 0 1 3 &4\nSTO 0 2 2 15 15");
  assert.deepEqual(kifu.setup.map(({ x, y }) => [x, y]), [[15, 3], [3, 15], [3, 3]]);
  for (let count = 2; count <= 9; count++) {
    assert.equal(read(`\\[GAMEBLACKNAME=흑\\]\nINI 0 1 ${count} &4\nSTO 0 2 2 0 0`).setup.length, count);
  }
});

test("읽을 수 없는 파일은 이유를 알려 준다", () => {
  assert.throws(() => read("안녕하세요"), KifuError);
  assert.throws(() => read("(;SZ[13];B[dd])"), /19줄/);
  assert.throws(() => read("(;B[zz])"), /좌표/);
  assert.throws(() => read("(;KM[6.5])"), /둔 수가 없어요/);
  assert.throws(() => read("(;B[pd];AB[dd])"), /도중에/);
});

test("날짜와 이름이 없는 기보도 있다", () => {
  const kifu = read("(;PB[홍길동];B[pd])");
  assert.equal(kifu.date, "");
  assert.equal(read("\\[GAMEBLACKNAME=흑\\]\nINI 0 1 0 &4\nSTO 0 2 1 0 0").date, "");
  assert.deepEqual(playersText(kifu), ["흑 홍길동", "백 이름 없음"]);
});

test("집 수를 우리말로 바꾼다", () => {
  assert.deepEqual([6.5, 0.5, 3, 0].map(pointsText), ["6집 반", "반집", "3집", "0집"]);
});
