import test from "node:test";
import assert from "node:assert/strict";
import { BLACK, WHITE } from "../rules.js";
import { DEFAULT_LIMITS, judgeAll, judgeMove } from "../judge.js";

const other = { x: 9, y: 9, lead: 0, winRate: 0.5, visits: 10, prior: 0.6, line: [] };
const reading = (lead, winRate = 0.5, candidates = [other], deep = true) => ({ lead, winRate, visits: 100, candidates, deep });
const black = { x: 3, y: 3, color: BLACK };
const white = { x: 15, y: 15, color: WHITE };
const grade = (loss, limits = DEFAULT_LIMITS) => judgeMove([black], [reading(0), reading(-loss)], 1, limits).grade;

test("집 손해가 기준을 넘는 만큼 등급이 정해진다", () => {
  assert.equal(grade(1.9), null);
  assert.equal(grade(2), "slip");
  assert.equal(grade(4.9), "slip");
  assert.equal(grade(5), "mistake");
  assert.equal(grade(10), "blunder");
});

test("기준을 바꾸면 같은 수의 등급도 바뀐다", () => {
  assert.equal(grade(5, { slip: 1, mistake: 3, blunder: 5 }), "blunder");
  assert.equal(grade(5, { slip: 6, mistake: 8, blunder: 12 }), null);
});

test("백의 수는 백 쪽에서 본 손해와 승률로 판정한다", () => {
  // 백이 3집 앞서다가(-3) 두고 나서 4집 뒤졌다(+4)
  const judged = judgeMove([white], [reading(-3, 0.3), reading(4, 0.8)], 1, DEFAULT_LIMITS);
  assert.equal(judged.loss, 7);
  assert.equal(judged.grade, "mistake");
  assert.ok(Math.abs(judged.before - 0.7) < 1e-9 && Math.abs(judged.after - 0.2) < 1e-9);
});

test("두고 나서 오히려 좋아졌으면 손해는 0이다", () => {
  assert.equal(judgeMove([black], [reading(0), reading(4)], 1, DEFAULT_LIMITS).loss, 0);
});

test("엔진의 첫 번째 추천과 같은 수는 악수라고 하지 않는다", () => {
  const same = { ...other, x: 3, y: 3 };
  const judged = judgeMove([black], [reading(0, 0.5, [same]), reading(-6)], 1, DEFAULT_LIMITS);
  assert.equal(judged.loss, 0);
  assert.equal(judged.drop, 6); // 다시 확인할 수를 고를 때는 원래 차이를 쓴다
});

test("아직 읽지 않은 국면이 있거나 같은 색이 이어서 둔 수는 판정하지 않는다", () => {
  assert.equal(judgeMove([black, white], [reading(0), null, reading(0)], 1, DEFAULT_LIMITS), null);
  assert.equal(judgeMove([black, black], [reading(0), reading(14), reading(14)], 1, DEFAULT_LIMITS), null);
  assert.equal(judgeAll([black, white], [reading(0), reading(-3), null], DEFAULT_LIMITS).length, 1);
});

test("좋은 수: 다른 곳은 크게 손해이고 첫눈에 뻔하지 않은 수", () => {
  const played = { x: 3, y: 3, lead: 2, winRate: 0.6, visits: 80, prior: 0.2, line: [] };
  const judge = (move, rest) => judgeMove([black], [reading(2, 0.6, [move, ...rest]), reading(2)], 1, DEFAULT_LIMITS).grade;
  assert.equal(judge(played, [{ ...other, lead: 0 }]), "good");
  assert.equal(judge(played, [{ ...other, lead: 0.1 }]), null, "다른 수도 괜찮으면 보통 수");
  assert.equal(judge(played, [{ ...other, lead: 0 }, { ...other, x: 10, lead: 1.5 }]), null, "가장 나은 다른 수와 견준다");
  assert.equal(judge({ ...played, prior: 0.95 }, [{ ...other, lead: 0 }]), null, "누구나 두는 수는 보통 수");
  assert.equal(judge(played, []), null, "견줄 수가 없으면 보통 수");
});

test("백의 좋은 수도 백 쪽에서 견준다", () => {
  const played = { x: 15, y: 15, lead: -2, winRate: 0.4, visits: 80, prior: 0.2, line: [] };
  const judged = judgeMove([white], [reading(-2, 0.4, [played, { ...other, lead: 3 }]), reading(-2)], 1, DEFAULT_LIMITS);
  assert.equal(judged.grade, "good");
});
