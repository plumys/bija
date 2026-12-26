import test from "node:test";
import assert from "node:assert/strict";
import { BLACK, WHITE } from "../rules.js";
import { DEFAULT_LIMITS, judgeAll, judgeMove, rateChange, rivalOf } from "../judge.js";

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

test("다른 곳에 두었을 때를 깊이 읽어 보았으면 그것과 견준다", () => {
  const played = { x: 3, y: 3, lead: 2, winRate: 0.6, visits: 80, prior: 0.2, line: [] };
  const readings = [reading(2, 0.6, [played, { ...other, lead: -3 }]), reading(2)];
  const judged = (others) => judgeMove([black], readings, 1, DEFAULT_LIMITS, others);
  assert.deepEqual([judged().gain, judged().grade], [5, "good"]);
  assert.deepEqual([judged().elsewhere, judged(new Map([[1, { ...other, lead: -1, winRate: 0.3 }]])).elsewhere], [0.5, 0.3]);
  assert.deepEqual([judged(new Map([[1, { ...other, lead: 1 }]])).gain, judged(new Map([[1, { ...other, lead: 1 }]])).grade], [1, null], "알고 보니 다른 곳도 괜찮았다");
  assert.equal(judged(new Map([[1, null]])).grade, "good", "견줄 곳을 읽지 못했으면 앞에서 읽은 것을 쓴다");
});

test("좋은 수의 기준도 바꿀 수 있다", () => {
  const played = { x: 3, y: 3, lead: 2, winRate: 0.6, visits: 80, prior: 0.2, line: [] };
  const judged = (good) => judgeMove([black], [reading(2, 0.6, [played, { ...other, lead: -1 }]), reading(2)], 1, { ...DEFAULT_LIMITS, good }).grade;
  assert.deepEqual([judged(3), judged(4)], ["good", null]);
});

test("견주어 볼 다른 곳: 엔진의 추천이 아니었으면 추천을, 추천이었으면 나머지 가운데 가장 나은 곳을 고른다", () => {
  const at = (x, lead) => ({ ...other, x, lead });
  assert.equal(rivalOf(black, reading(0, 0.5, [at(9, 1), { ...other, x: 3, y: 3 }, at(10, 5)])).x, 9);
  assert.equal(rivalOf(black, reading(0, 0.5, [{ ...other, x: 3, y: 3 }, at(9, -5), at(10, -2), { pass: true, lead: 9 }])).x, 10);
  assert.equal(rivalOf(white, reading(0, 0.5, [{ ...other, x: 15, y: 15 }, at(9, -5), at(10, -2)])).x, 9, "백은 흑이 덜 앞서는 쪽이 낫다");
  assert.equal(rivalOf(black, reading(0, 0.5, [{ ...other, x: 3, y: 3 }])), null);
  assert.equal(rivalOf(black, reading(0, 0.5, [{ pass: true, lead: 0 }])), null);
});

test("승률이 얼마나 바뀌었는지 적는다. 화면에 적는 정수끼리 뺀다", () => {
  assert.equal(rateChange({ before: 0.5, after: 0.52 }), "+2%");
  assert.equal(rateChange({ before: 0.9, after: 0.3 }), "−60%");
  assert.equal(rateChange({ before: 0.504, after: 0.496 }), "0%");
  assert.equal(rateChange({ before: 0.999, after: 0.001 }), "−98%", "0%와 100%는 쓰지 않으므로 99에서 1을 뺀다");
  assert.equal(rateChange({ grade: "good", before: 0.6, after: 0.6, elsewhere: 0.45 }), "+15%", "좋은 수는 다른 곳에 두었을 때와 견준다");
});
