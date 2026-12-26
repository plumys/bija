// 판정을 말로 바꾸는 일을 확인한다. 실행: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { BLACK, WHITE } from "../rules.js";
import { describeVerdict, shortScore } from "../verdict.js";

const item = (changes) => ({ move: { x: 3, y: 3, color: BLACK }, grade: null, loss: 0, gain: 1, checked: true, before: 0.5, after: 0.5, elsewhere: 0.5, ...changes });
const lines = (changes, number = 7) => {
  const { name, headline, detail } = describeVerdict(item(changes), number);
  return [name, headline, detail];
};

test("악수는 집 손해와 승률의 변화를 붉은색으로 적는다", () => {
  assert.deepEqual(lines({ grade: "mistake", loss: 7.24, before: 0.8, after: 0.2 }), ["흑 악수", "7.2집 손해", "승률 −60%"]);
  assert.deepEqual(lines({ grade: "slip", loss: 2.6, checked: false, move: { x: 3, y: 3, color: WHITE } }), ["백 아쉬운 수", "약 3집 손해", "승률 변화 없음"]);
  assert.deepEqual(["blunder", "mistake", "slip", "good", null].map((grade) => describeVerdict(item({ grade }), 7).tone), ["bad", "bad", "bad", "good", null]);
});

test("좋은 수는 다른 곳보다 집과 승률이 얼마나 이득인지 적는다", () => {
  assert.deepEqual(lines({ grade: "good", gain: 3.14, elsewhere: 0.38 }), ["흑 좋은 수", "3.1집 이득", "승률 +12%"]);
  assert.deepEqual(["good", "mistake"].map((grade) => describeVerdict(item({ grade }), 7).basis), ["다른 곳보다", ""]);
  assert.equal(lines({ grade: "good", gain: 3.14, checked: false })[1], "약 3집 이득");
});

test("보통 수는 몇 번째 수인지 적고, 물어본 수면 둘 만한지 답한다", () => {
  assert.deepEqual(lines({ loss: 0.3 }), ["흑 7수", "손해 거의 없음", "승률 변화 없음"]);
  assert.deepEqual(lines({ loss: 1.3, move: { pass: true, color: WHITE } }), ["백 한 수 쉼", "1.3집 손해", "승률 변화 없음"]);
  assert.deepEqual(lines({ loss: 0.3 }, null).slice(0, 2), ["흑 좋은 자리", "손해 거의 없음"]);
  assert.deepEqual(lines({ loss: 1.3 }, null).slice(0, 2), ["흑 둘 만한 자리", "1.3집 손해"]);
  assert.deepEqual([describeVerdict(item({ loss: 0.3 })).tone, describeVerdict(item({ loss: 1.3 })).tone], ["good", null]);
});

test("목록에는 손해를 빼기로, 이득을 더하기로 적는다", () => {
  assert.equal(shortScore(item({ grade: "mistake", loss: 7.24 })), "−7.2집");
  assert.equal(shortScore(item({ grade: "good", gain: 3.14 })), "+3.1집");
  assert.equal(shortScore(item({ grade: "slip", loss: 3.4, checked: false })), "약 −3집");
});
