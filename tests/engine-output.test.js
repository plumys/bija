import test from "node:test";
import assert from "node:assert/strict";
import { BLACK, WHITE } from "../rules.js";
import { readPoint, toReading } from "../engine-output.js";

const move = (x, y, scoreLead, visits, winRate = 0.5) => ({ x, y, scoreLead, winRate, visits, prior: 0.2, pv: ["D4", "pass"] });
const answer = (moves) => ({ rootScoreLead: 3, rootWinRate: 0.6, rootVisits: 16, moves });
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 0.01, `${actual} ≠ ${expected}`);

test("엔진이 부르는 자리 이름을 읽는다", () => {
  assert.deepEqual(readPoint("A19"), { x: 0, y: 0 });
  assert.deepEqual(readPoint("J1"), { x: 8, y: 18 }); // I는 쓰지 않는다
  assert.deepEqual(readPoint("pass"), { pass: true });
});

test("후보를 우리 모양으로 바꾸고, 읽지 않은 수는 뺀다", () => {
  const { visits, candidates } = toReading(answer([move(3, 15, 1, 9), move(-1, -1, 0, 2), move(5, 5, 0, 0)]), BLACK);
  assert.equal(visits, 16);
  assert.deepEqual(candidates.map(({ x, y, pass }) => ({ x, y, pass })), [
    { x: 3, y: 15, pass: undefined },
    { x: undefined, y: undefined, pass: true },
  ]);
  assert.deepEqual(candidates[0].line, [{ x: 3, y: 15 }, { pass: true }]);
});

test("형세를 어림할 때 둘 차례인 쪽에 나쁜 수는 적게 섞는다", () => {
  // 똑같이 읽었어도 9집 나쁜 수는 거의 섞이지 않는다. 그냥 평균하면 5.5집이다.
  close(toReading(answer([move(3, 3, 10, 5, 0.9), move(4, 4, 1, 5, 0.1)]), BLACK).lead, 9.57);
  close(toReading(answer([move(3, 3, 10, 5, 0.9), move(4, 4, 1, 5, 0.1)]), BLACK).winRate, 0.862);
  // 백 차례면 흑의 집이 적을수록 좋은 수다
  close(toReading(answer([move(3, 3, 10, 5), move(4, 4, 1, 5)]), WHITE).lead, 1.43);
  close(toReading(answer([move(3, 3, -10, 5), move(4, 4, -1, 5)]), WHITE).lead, -9.57);
});

test("값이 같으면 많이 읽은 만큼 섞고, 차이가 아주 커도 계산이 된다", () => {
  close(toReading(answer([move(3, 3, 2, 12, 0.6), move(4, 4, 2, 4, 0.2)]), BLACK).winRate, 0.5);
  close(toReading(answer([move(3, 3, 300, 1), move(4, 4, -300, 15)]), BLACK).lead, 300);
  close(toReading(answer([move(3, 3, 300, 1), move(4, 4, -300, 15)]), WHITE).lead, -300);
});

test("후보가 없으면 엔진이 알려 준 값을 쓴다", () => {
  const { lead, winRate } = toReading(answer([]), BLACK);
  assert.deepEqual([lead, winRate], [3, 0.6]);
});
