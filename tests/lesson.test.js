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
// 기보의 number번째 수를 가르친다. 그림은 이름으로 찾기 쉽게 { 이름: 그림 }으로 바꾼다
function lessonOf({ number = 3, game = positions, read = readings, item = items[number - 1], ...options } = {}) {
  const scene = { before: game[number - 1], after: game[number], readings: { before: read[number - 1], after: read[number] } };
  const { real, pictures } = makeLesson({ ...scene, item, next: items[number], missed: 2, owners: null, ...options });
  return { real, titles: pictures.map(({ title }) => title), tones: pictures.map(({ tone }) => tone), first: pictures[0], second: pictures[1] };
}

test("수순과 설명과 땅 표시를 한데 모은다", () => {
  const lesson = lessonOf({ owners: { better: land(0.8), worse: land(-0.8) } });
  assert.deepEqual(lesson.real, { x: 9, y: 9, color: BLACK, grade: "mistake" });
  assert.deepEqual([lesson.titles, lesson.tones], [["더 좋은 수순", "악수가 나쁜 까닭"], ["good", "bad"]]);
  assert.deepEqual(lesson.first.moves.map(({ x, y, color }) => [x, y, color]), [[16, 3, BLACK], [16, 5, WHITE]]);
  assert.match(lesson.first.text, /우상귀가 흑집이 돼요\. 이렇게 두었으면 흑이 1\.0집 앞섰어요\.$/);
  assert.match(lesson.second.text, /^백이 1로 두면 우상귀가 백집이 돼요\. 실전에서도 백이 1 자리에 두었어요\. 형세가 뒤집혀서 이제 백이 7\.0집 앞서요\.$/);
  assert.ok(lesson.first.squares.length > 20 && lesson.first.squares.every(({ color }) => color === BLACK));
  assert.ok(lesson.second.squares.every(({ color }) => color === WHITE));
  assert.deepEqual([lesson.first.triangles, lesson.second.triangles], [[], []]);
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
  const lesson = lessonOf({ number: 5, game: kifu.positions, read, item: bad, next: null });
  const stones = [{ x: 3, y: 3, color: BLACK }, { x: 3, y: 4, color: BLACK }];
  assert.match(lesson.first.text, /1은 단수에 몰린 흑△ 두 점을 살리는 수예요\./);
  assert.match(lesson.second.text, /^백이 1로 흑△ 두 점을 바로 따내요\./);
  assert.deepEqual([lesson.first.triangles, lesson.second.triangles], [stones, stones]);
});

test("누구 땅인지 아직 모르면 땅 이야기와 표시 없이 수순과 집 차이만 말한다", () => {
  const lesson = lessonOf({ waiting: true });
  assert.deepEqual([lesson.first.squares, lesson.second.squares], [[], []]);
  assert.equal(lesson.first.moves.length, 2);
  assert.match(lesson.first.text, /1이 더 급했어요\. 1은 빈 귀를 먼저 차지하는 큰 자리예요\. 이렇게 두었으면 흑이 1\.0집 앞섰어요\. 분석을 마치면 까닭도 찾아볼 수 있어요\.$/);
});

// 흑 3이 다른 곳보다 5집 이득인 좋은 수였다면
const other = { x: 16, y: 3, lead: -4, line: [at(16, 3), at(9, 8), at(16, 5), at(3, 9)] };
const played = { ...at(9, 9), lead: 1, prior: 0.3, line: [at(9, 9), at(10, 9)] };
const praised = [...readings.slice(0, 2), { ...reading(1), candidates: [played, { ...other, prior: 0.2 }] }, reading(1, at(10, 9), at(10, 8)), reading(1, at(3, 15))];
const [good] = judgeAll(moves, praised, DEFAULT_LIMITS).filter(({ grade }) => grade === "good");

test("좋은 수는 좋은 까닭부터 보여 주고, 다른 곳에 두면 어떻게 되는지 견준다", () => {
  assert.equal(good.number, 3);
  const middle = (value) => Float32Array.from({ length: SIZE * SIZE }, (_, i) => (i % SIZE >= 7 && i % SIZE <= 11 && i > SIZE * 6 && i < SIZE * 12 ? value : 0));
  const lesson = lessonOf({ read: praised, item: good, other, owners: { better: middle(0.8), worse: middle(-0.8) } });
  assert.deepEqual([lesson.real.grade, lesson.titles, lesson.tones], ["good", ["좋은 까닭", "다른 곳에 두면"], ["good", "bad"]]);
  assert.deepEqual(lesson.first.moves.map(({ x, y, color }) => [x, y, color]), [[10, 9, WHITE], [10, 8, BLACK]]);
  assert.deepEqual(lesson.second.moves.map(({ x, y, color }) => [x, y, color]), [[16, 3, BLACK], [9, 8, WHITE], [16, 5, BLACK]]);
  assert.match(lesson.first.text, /중앙이 흑집이 돼요\. 덕분에 흑이 1\.0집 앞선 형세를 지켜요\.$/);
  assert.match(lesson.second.text, /^○ 말고 가장 나은 자리는 1이에요\. 하지만 백이 2로 두면 중앙이 백집이 돼요\. 형세가 뒤집혀서 이제 백이 4\.0집 앞서요\.$/);
  assert.ok(lesson.first.squares.length > 20 && lesson.second.squares.every(({ color }) => color === WHITE));
});

test("보통 수는 그 수 다음부터 보여 주고 좋고 나쁜 색을 쓰지 않는다. 견줄 곳이 없으면 그림이 하나다", () => {
  const item = { ...good, grade: null, best: false, loss: 0.8 };
  const lesson = lessonOf({ read: praised, item, other, asked: true });
  assert.deepEqual([lesson.titles, lesson.tones], [["이 수 다음", "엔진의 추천"], ["plain", "plain"]]);
  assert.deepEqual(lesson.first.moves[0], { x: 10, y: 9, color: WHITE });
  assert.deepEqual(lesson.second.moves[0], { x: 16, y: 3, color: BLACK });
  const alone = lessonOf({ read: praised, item, other: null, asked: true });
  assert.deepEqual(alone.titles, ["이 수 다음"]);
});
