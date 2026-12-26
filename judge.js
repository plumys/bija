// 엔진이 읽은 결과로 좋은 수와 악수를 가린다. 계산만 하고 화면과 엔진은 건드리지 않는다.
//
// 읽은 결과(reading) 하나는 국면 하나에 대한 엔진의 생각이다. 모두 흑을 기준으로 적는다.
//   lead        흑이 앞선 집. 음수면 백이 앞섰다
//   winRate     흑이 이길 확률. 0~1
//   visits      수읽기 횟수. 많을수록 믿을 만하다
//   deep        다시 깊이 읽은 결과인지
//   candidates  다음 수 후보. 많이 읽은 순서. [{ x, y } 또는 { pass: true }, lead, winRate, visits, prior, line]
//               prior는 읽기 전에 첫눈에 떠올린 정도(0~1), line은 예상 수순

import { BLACK } from "./rules.js";

// 손해로 보이는 수를 다시 볼 때의 수읽기 횟수. 설정에서 LEVELS 가운데 하나를 고른다.
export const DEFAULT_VISITS = 100;
export const LEVELS = [50, 100, 200, 400, 800, 1600];

// 모든 수를 빠르게 훑을 때는 그 6분의 1쯤만 읽는다. 재어 보니 10번만 읽으면 집 계산이 눈에 띄게 흔들려서,
// 16번보다 줄이지는 않는다.
export const QUICK = 16;
export const quickOf = (visits) => Math.max(QUICK, Math.round(visits * 0.16));

// 몇 집 이상 손해면 어떤 수로 볼지. good은 다른 곳보다 몇 집 이상 이득이어야 좋은 수로 볼지. 설정에서 바꿀 수 있다.
export const DEFAULT_LIMITS = { slip: 2, mistake: 5, blunder: 10, good: 2 };

export const GRADES = {
  blunder: "큰 악수",
  mistake: "악수",
  slip: "아쉬운 수",
  good: "좋은 수",
};

export const isBad = (grade) => grade === "blunder" || grade === "mistake" || grade === "slip";

// 좋은 수: 손해가 거의 없고, 다른 곳에 두었으면 limits.good 넘게 손해였을 자리를 찾은 수.
// 엔진이 첫눈에 90% 넘게 떠올리는, 누구나 두는 뻔한 수는 뺀다.
const GOOD = { loss: 0.5, prior: 0.9 };

// 뻔한 수인지는 따지지 않고, 다른 곳보다 그만큼 이득인 자리인지만 본다
export const isWorth = ({ loss, gain }, limits) => loss <= GOOD.loss && gain !== null && gain >= limits.good;

// 둔 사람 쪽에서 본 값으로 바꾼다.
const fromSide = (color, lead) => (color === BLACK ? lead : -lead);

// 승률을 화면에 적을 정수로 바꾼다. 아무리 기울어도 0%나 100%라고는 하지 않는다.
export const percent = (rate) => Math.max(1, Math.min(99, Math.round(rate * 100)));

// 판정한 수로 승률이 얼마나 바뀌었는지. "+2%", "−60%", "0%"
// 좋은 수는 집과 마찬가지로 다른 곳에 두었을 때와 견준다. 두기 전과 견주면 늘 그대로이기 때문이다.
export function rateChange({ grade, before, after, elsewhere }) {
  const change = percent(after) - percent(grade === "good" ? elsewhere : before);
  return `${change > 0 ? "+" : change < 0 ? "−" : ""}${Math.abs(change)}%`;
}

function samePoint(a, b) {
  return a.pass || b.pass ? Boolean(a.pass && b.pass) : a.x === b.x && a.y === b.y;
}

// 둔 수와 견주어 볼 다른 곳. 엔진의 첫 번째 추천을 고르되, 그것이 둔 수라면 나머지 가운데 가장 나은 곳이다. 없으면 null
export function rivalOf(move, { candidates }) {
  const others = candidates.filter((candidate) => !candidate.pass && !samePoint(candidate, move));
  if (others.length === 0 || others[0] === candidates[0]) return others[0] ?? null;
  return others.reduce((best, other) => (fromSide(move.color, other.lead) > fromSide(move.color, best.lead) ? other : best));
}

// 수 하나를 판정한다.
//   before, after  그 수를 두기 전과 둔 뒤의 국면을 읽은 결과
//   other          견주어 볼 다른 곳(rivalOf)에 두었을 때를 깊이 읽은 결과 { lead, winRate }. 아직 읽지 않았으면 null
// 돌려주는 것
//   drop           그 수로 줄어든 집. 음수면 늘었다
//   loss           그 수로 잃은 집. 0보다 작아지지 않는다
//   gain           다른 곳보다 이득인 집. 견줄 곳이 없으면 null
//   best           엔진의 첫 번째 추천과 같은 수인지
//   prior          엔진이 그 수를 첫눈에 떠올린 정도. 0~1
//   before, after  두기 전과 둔 뒤에, 둔 사람의 승률
//   elsewhere      다른 곳에 두었다면 그 사람의 승률. 견줄 곳이 없으면 null
//   grade          "blunder" | "mistake" | "slip" | "good" | null(보통 수)
//   checked        앞뒤 국면을 깊이 읽고 내린 판정인지
export function judge(move, before, after, limits, other = null) {
  const side = (reading) => fromSide(move.color, reading.lead);
  const drop = side(before) - side(after);
  // 엔진도 첫 번째로 고른 수라면 더 나은 수를 알려 줄 수 없으므로 손해로 치지 않는다
  const best = before.candidates.length > 0 && samePoint(before.candidates[0], move);
  const loss = best ? 0 : Math.max(0, drop);
  const played = before.candidates.find((candidate) => samePoint(candidate, move));
  const others = other ? [other] : before.candidates.filter((candidate) => candidate !== played);
  const rival = others.length > 0 ? others.reduce((best, each) => (side(each) > side(best) ? each : best)) : null;
  const gain = rival && side(after) - side(rival);

  const rate = (reading) => (move.color === BLACK ? reading.winRate : 1 - reading.winRate);
  const isGood = played && !played.pass && played.prior < GOOD.prior && isWorth({ loss, gain }, limits);
  return {
    move,
    drop,
    loss,
    gain,
    best,
    prior: played?.prior ?? 0,
    before: rate(before),
    after: rate(after),
    elsewhere: rival && rate(rival),
    grade: ["blunder", "mistake", "slip"].find((grade) => loss >= limits[grade]) ?? (isGood ? "good" : null),
    checked: Boolean(before.deep && after.deep),
  };
}

// 기보의 number번째 수를 판정하고 번호(number)를 붙인다. 앞뒤 국면을 아직 읽지 않았으면 null
// others: 수의 번호 → 다른 곳에 두었을 때를 읽은 결과. review.js의 설명
export function judgeMove(moves, readings, number, limits, others) {
  const move = moves[number - 1];
  const before = readings[number - 1];
  const after = readings[number];
  // 같은 색이 이어서 두면 앞뒤를 견줄 수 없다
  if (!move || !before || !after || moves[number]?.color === move.color) return null;
  return { number, ...judge(move, before, after, limits, others?.get(number)) };
}

export function judgeAll(moves, readings, limits, others) {
  return moves.map((_, i) => judgeMove(moves, readings, i + 1, limits, others)).filter(Boolean);
}
