// 엔진(katago-web)의 답을 우리 모양으로 바꾼다. 계산만 하고 엔진은 부르지 않는다.

import { BLACK, SIZE } from "./rules.js";

const SPREAD = 3; // 가장 좋은 후보보다 3집 나쁠 때마다 형세 계산에 섞는 양을 약 3분의 1로 줄인다

// "C4" 같은 이름을 { x, y }로 바꾼다. 가로는 I를 빼고 A~T, 세로는 아래부터 1~19
export function readPoint(name) {
  if (name === "pass") return { pass: true };
  return { x: "ABCDEFGHJKLMNOPQRST".indexOf(name[0]), y: SIZE - Number(name.slice(1)) };
}

// color: 그 국면에서 둘 차례인 색. 돌려주는 모양은 judge.js의 설명과 같다.
export function toReading(result, color) {
  const candidates = result.moves
    .filter((move) => move.visits > 0)
    .map((move) => ({
      ...(move.x < 0 ? { pass: true } : { x: move.x, y: move.y }),
      lead: move.scoreLead,
      winRate: move.winRate,
      visits: move.visits,
      prior: move.prior,
      line: move.pv.map(readPoint),
    }));
  const { lead, winRate } = blend(candidates, color) ?? { lead: result.rootScoreLead, winRate: result.rootWinRate };
  return { lead, winRate, visits: result.rootVisits, candidates };
}

// 후보들의 값을 섞어 이 국면의 형세를 어림한다. 후보가 없으면 null
//
// 엔진도 평균을 알려 주지만, 거기에는 슬쩍 살펴보고 버린 수까지 똑같이 들어 있다. 어차피 두지 않을 나쁜 수가
// 섞이니 둘 차례인 쪽이 늘 조금 불리하게 나오고, 그러면 악수의 손해가 0.5집쯤 작아 보인다.
// 그래서 많이 읽은 수일수록 많이, 나쁜 수일수록 적게 섞는다.
function blend(candidates, color) {
  if (candidates.length === 0) return null;
  const side = color === BLACK ? 1 : -1;
  const best = Math.max(...candidates.map((candidate) => side * candidate.lead));
  let total = 0;
  let lead = 0;
  let winRate = 0;
  for (const candidate of candidates) {
    const weight = candidate.visits * Math.exp((side * candidate.lead - best) / SPREAD);
    total += weight;
    lead += weight * candidate.lead;
    winRate += weight * candidate.winRate;
  }
  return { lead: lead / total, winRate: winRate / total };
}
