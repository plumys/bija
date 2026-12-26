// 질문하기의 답을 만드는 일을 확인한다. 실행: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { BLACK, SIZE, WHITE, newPosition, playMove } from "../rules.js";
import { DEFAULT_LIMITS } from "../judge.js";
import { MOST, answerQuestion } from "../question.js";

const start = playMove(newPosition(), { x: 15, y: 3, color: BLACK }).position;
const put = (position, x, y, color) => playMove(position, { x, y, color }).position;
const asked = put(start, 3, 3, WHITE); // 백이 (3, 3)에 둔 수를 묻는다
const at = (x, y, lead, prior = 0.3) => ({ x, y, lead, prior, visits: 10, winRate: 0.5, line: [{ x, y }, { x, y: y + 2 }] });

// 국면마다 정해 둔 답을 하는 가짜 읽기. 이름은 판에 놓인 마지막 수의 자리다
function fakeRead(answers, stopAt = Infinity) {
  const log = [];
  const read = async (position, color, deep) => {
    const { x, y } = position.lastMove;
    log.push([`${x},${y}`, color, deep]);
    if (log.length >= stopAt) return null;
    const { lead = 0, candidates = [], land = 0 } = answers[`${x},${y}`] ?? {};
    return { lead, winRate: 0.5 + lead / 100, visits: 100, candidates, owners: new Float32Array(SIZE * SIZE).fill(land) };
  };
  return { read, log };
}

const ask = (read, limits = DEFAULT_LIMITS) => answerQuestion({ before: start, after: asked, limits, read });

test("악수를 물으면 엔진의 추천과 견주고, 두 그림의 끝을 읽는다", async () => {
  const { read, log } = fakeRead({ "15,3": { lead: -8, candidates: [at(3, 15, -8)] }, "3,3": { lead: -1, candidates: [at(3, 16, -1)] } });
  const { item, lesson } = await ask(read);
  assert.deepEqual([item.grade, item.loss, item.checked], ["mistake", 7, true]);
  assert.deepEqual(lesson.pictures.map(({ title, tone }) => [title, tone]), [["더 좋은 수순", "good"], ["악수가 나쁜 까닭", "bad"]]);
  assert.deepEqual(lesson.real, { x: 3, y: 3, color: WHITE, grade: "mistake" });
  assert.match(lesson.pictures[0].text, /^백은 ×보다 1이 더 급해요\./);
  assert.deepEqual(log, [["15,3", WHITE, true], ["3,3", BLACK, true], ["3,17", WHITE, false], ["3,18", BLACK, false]]);
  assert.ok(log.length <= MOST);
});

test("좋은 수를 물으면 다른 곳에 두었을 때를 깊이 읽어 견준다", async () => {
  const candidates = [at(3, 3, -8), at(3, 15, -6)];
  const { read, log } = fakeRead({ "15,3": { lead: -8, candidates }, "3,3": { lead: -8, candidates: [at(3, 16, -8)] }, "3,15": { lead: -4, candidates: [at(3, 4, -4)] } });
  const { item, lesson } = await ask(read);
  assert.deepEqual([item.grade, item.gain, item.best], ["good", 4, true]);
  assert.deepEqual(lesson.pictures.map(({ title }) => title), ["좋은 까닭", "다른 곳에 두면"]);
  assert.deepEqual(lesson.pictures[1].moves.slice(0, 2).map(({ x, y, color }) => [x, y, color]), [[3, 15, WHITE], [3, 4, BLACK]]);
  assert.deepEqual(log[2], ["3,15", BLACK, true]);
  assert.equal(log.length, MOST);
});

test("누구나 두는 뻔한 수라도, 꼭 필요한 수면 왜 그런지 말해 준다", async () => {
  const candidates = [at(3, 3, -8, 0.99), at(3, 15, 5)];
  const { read } = fakeRead({ "15,3": { lead: -8, candidates }, "3,3": { lead: -8, candidates: [at(3, 16, -8)] }, "3,15": { lead: 5, candidates: [at(3, 4, 5)] } });
  const { item, lesson } = await ask(read);
  assert.equal(item.grade, "good");
  assert.match(lesson.pictures[0].text, /^지금 꼭 두어야 할 자리예요\./);
});

test("보통 수를 물으면 그 수 다음부터 보여 주고 엔진의 추천과 견준다", async () => {
  const candidates = [at(3, 15, -8), at(3, 3, -7)];
  const { read } = fakeRead({ "15,3": { lead: -8, candidates }, "3,3": { lead: -7, candidates: [at(3, 16, -7)] }, "3,15": { lead: -8, candidates: [at(3, 4, -8)] } });
  const { item, lesson } = await ask(read);
  assert.deepEqual([item.grade, item.loss], [null, 1]);
  assert.deepEqual(lesson.pictures.map(({ title, tone }) => [title, tone]), [["이 수 다음", "plain"], ["엔진의 추천", "plain"]]);
});

test("도중에 그만두면 답하지 않는다", async () => {
  const candidates = [at(3, 3, -8), at(3, 15, -6)];
  const answers = { "15,3": { lead: -8, candidates }, "3,3": { lead: -8, candidates: [at(3, 16, -8)] }, "3,15": { lead: -4, candidates: [at(3, 4, -4)] } };
  for (let stopAt = 1; stopAt <= MOST; stopAt++) {
    const { read, log } = fakeRead(answers, stopAt);
    assert.equal(await ask(read), null);
    assert.equal(log.length, stopAt);
  }
});

test("엔진이 다음 수를 찾지 못하면 판정만 알려 준다", async () => {
  const { read } = fakeRead({ "15,3": { lead: -8, candidates: [at(3, 3, -8)] }, "3,3": { lead: -8 } });
  const { item, lesson } = await ask(read);
  assert.deepEqual([item.grade, lesson], [null, null]);
});
