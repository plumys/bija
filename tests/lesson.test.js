import test from "node:test";
import assert from "node:assert/strict";
import { BLACK, SIZE, WHITE } from "../rules.js";
import { buildPositions } from "../kifu.js";
import { DEFAULT_LIMITS, judgeAll } from "../judge.js";
import { makeLesson } from "../lesson.js";

// 흑 1, 백 2, 흑 3(악수), 백 4
const moves = [[3, 3], [15, 15], [9, 9], [15, 3]].map(([x, y], i) => ({ x, y, color: i % 2 ? WHITE : BLACK }));
const { positions } = buildPositions({ setup: [], firstColor: BLACK, moves });
const reading = (lead, ...line) => ({ lead, winRate: 0.5, visits: 100, deep: true, candidates: [{ ...line[0], lead, prior: 0.5, line }] });
const at = (x, y) => ({ x, y });
const readings = [reading(0, at(3, 3)), reading(0, at(15, 15)), reading(1, at(16, 3), at(16, 5)), reading(-7, at(15, 3), at(16, 5)), reading(-7, at(3, 15))];
const land = (value) => Float32Array.from({ length: SIZE * SIZE }, (_, i) => (i % SIZE >= 13 && i < SIZE * 6 ? value : 0));
const items = judgeAll(moves, readings, DEFAULT_LIMITS);
const lessonOf = (options) => makeLesson({ positions, readings, item: items[2], next: items[3], missed: 2, waiting: false, owners: null, ...options });

test("수순과 설명과 땅 표시를 한데 모은다", () => {
  const lesson = lessonOf({ owners: { better: land(0.8), worse: land(-0.8) } });
  assert.deepEqual(lesson.real, { x: 9, y: 9, color: BLACK, grade: "mistake" });
  assert.deepEqual(lesson.better.moves.map(({ x, y, color }) => [x, y, color]), [[16, 3, BLACK], [16, 5, WHITE]]);
  assert.match(lesson.better.text, /우상귀가 흑집이 돼요\. 이렇게 두었으면 흑이 1\.0집 앞섰어요\.$/);
  assert.match(lesson.worse.text, /^백이 1로 두면 우상귀가 백집이 돼요\. 실전에서도 백이 1 자리에 두었어요\. 형세가 뒤집혀서 이제 백이 7\.0집 앞서요\.$/);
  assert.ok(lesson.better.squares.length > 20 && lesson.better.squares.every(({ color }) => color === BLACK));
  assert.ok(lesson.worse.squares.every(({ color }) => color === WHITE));
  assert.deepEqual([lesson.better.triangles, lesson.worse.triangles], [[], []]);
});

test("설명에서 △라고 부른 돌에 표시한다", () => {
  // 흑 1과 3이 단수에 몰린 채 5가 다른 곳에 두어, 백 6에 두 점이 따먹힌다
  const played = [[3, 3], [2, 3], [3, 4], [2, 4], [15, 15], [3, 5]].map(([x, y], i) => ({ x, y, color: i % 2 ? WHITE : BLACK }));
  const setup = [[3, 2], [4, 3], [4, 4]].map(([x, y]) => ({ x, y, color: WHITE }));
  const kifu = buildPositions({ setup, firstColor: BLACK, moves: played });
  const lines = [at(3, 3), at(2, 3), at(3, 4), at(2, 4), at(3, 5), at(3, 5), at(9, 9)];
  const leads = [0, 0, 0, 0, 0, -20, -20];
  const read = lines.map((point, i) => reading(leads[i], point));
  const [bad] = judgeAll(played, read, DEFAULT_LIMITS).filter(({ number }) => number === 5);
  const lesson = lessonOf({ positions: kifu.positions, readings: read, item: bad, next: null });
  const stones = [{ x: 3, y: 3, color: BLACK }, { x: 3, y: 4, color: BLACK }];
  assert.match(lesson.better.text, /1은 단수에 몰린 흑△ 두 점을 살리는 수예요\./);
  assert.match(lesson.worse.text, /^백이 1로 흑△ 두 점을 바로 따내요\./);
  assert.deepEqual([lesson.better.triangles, lesson.worse.triangles], [stones, stones]);
});

test("누구 땅인지 아직 모르면 땅 이야기와 표시 없이 수순과 집 차이만 말한다", () => {
  const lesson = lessonOf({ waiting: true });
  assert.deepEqual([lesson.better.squares, lesson.worse.squares], [[], []]);
  assert.equal(lesson.better.moves.length, 2);
  assert.match(lesson.better.text, /1이 더 급했어요\. 이렇게 두었으면 흑이 1\.0집 앞섰어요\. 분석을 마치면 까닭도 찾아볼 수 있어요\.$/);
});
