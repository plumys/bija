// 엔진이 읽은 결과로 좋은 수와 악수를 가린다. 계산만 하고 화면과 엔진은 건드리지 않는다.
//
// 읽은 결과(reading) 하나는 국면 하나에 대한 엔진의 생각이다. 모두 흑을 기준으로 적는다.
//   lead        흑이 앞선 집. 음수면 백이 앞섰다
//   winRate     흑이 이길 확률. 0~1
//   visits      수읽기 횟수. 많을수록 믿을 만하다
//   deep        다시 깊이 읽은 결과인지
//   candidates  다음 수 후보. 많이 읽은 순서. [{ x, y } 또는 { pass: true }, lead, visits, prior, line]
//               prior는 읽기 전에 첫눈에 떠올린 정도(0~1), line은 예상 수순

import { BLACK } from "./rules.js";

export const QUICK = 16;  // 모든 수를 빠르게 훑을 때의 수읽기 횟수
export const DEEP = 100;  // 손해로 보이는 수를 다시 볼 때

// 몇 집 이상 손해면 어떤 수로 볼지. 설정에서 바꿀 수 있다.
export const DEFAULT_LIMITS = { slip: 2, mistake: 5, blunder: 10 };

export const GRADES = {
  blunder: "큰 악수",
  mistake: "악수",
  slip: "아쉬운 수",
  good: "좋은 수",
};

// 좋은 수: 손해가 거의 없고, 다른 곳에 두었으면 아쉬운 수가 되었을 자리를 찾은 수.
// 엔진이 첫눈에 90% 넘게 떠올리는, 누구나 두는 뻔한 수는 뺀다.
const GOOD = { loss: 0.5, prior: 0.9 };

// 둔 사람 쪽에서 본 값으로 바꾼다.
const fromSide = (color, lead) => (color === BLACK ? lead : -lead);

// 승률을 화면에 적을 정수로 바꾼다. 아무리 기울어도 0%나 100%라고는 하지 않는다.
export const percent = (rate) => Math.max(1, Math.min(99, Math.round(rate * 100)));

export function samePoint(a, b) {
  return a.pass || b.pass ? Boolean(a.pass && b.pass) : a.x === b.x && a.y === b.y;
}

// number번째 수를 판정한다. 앞뒤 국면을 아직 읽지 않았으면 null
//   loss    그 수로 잃은 집. 0보다 작아지지 않는다
//   before, after  둔 사람의 승률이 어떻게 바뀌었는지
//   grade   "blunder" | "mistake" | "slip" | "good" | null(보통 수)
//   checked 앞뒤 국면을 깊이 읽고 내린 판정인지
export function judgeMove(moves, readings, number, limits) {
  const move = moves[number - 1];
  const before = readings[number - 1];
  const after = readings[number];
  // 같은 색이 이어서 두면 앞뒤를 견줄 수 없다
  if (!move || !before || !after || moves[number]?.color === move.color) return null;

  const drop = fromSide(move.color, before.lead) - fromSide(move.color, after.lead);
  // 엔진도 첫 번째로 고른 수라면 더 나은 수를 알려 줄 수 없으므로 손해로 치지 않는다
  const isBest = before.candidates.length > 0 && samePoint(before.candidates[0], move);
  const loss = isBest ? 0 : Math.max(0, drop);

  const rate = (reading) => (move.color === BLACK ? reading.winRate : 1 - reading.winRate);
  return {
    number,
    move,
    drop,
    loss,
    before: rate(before),
    after: rate(after),
    grade: gradeOf(move, before, after, loss, limits),
    checked: Boolean(before.deep && after.deep),
  };
}

function gradeOf(move, before, after, loss, limits) {
  if (loss >= limits.blunder) return "blunder";
  if (loss >= limits.mistake) return "mistake";
  if (loss >= limits.slip) return "slip";
  return isGood(move, before, after, loss, limits) ? "good" : null;
}

function isGood(move, before, after, loss, limits) {
  if (move.pass || loss > GOOD.loss) return false;
  const played = before.candidates.find((candidate) => samePoint(candidate, move));
  if (!played || played.prior >= GOOD.prior) return false;
  const others = before.candidates.filter((candidate) => candidate !== played);
  if (others.length === 0) return false;
  const best = Math.max(...others.map((candidate) => fromSide(move.color, candidate.lead)));
  return fromSide(move.color, after.lead) - best >= limits.slip;
}

export function judgeAll(moves, readings, limits) {
  return moves.map((_, i) => judgeMove(moves, readings, i + 1, limits)).filter(Boolean);
}
