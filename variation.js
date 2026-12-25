// 참고도의 수순을 만든다. 엔진이 찾은 예상 수순을 다듬어 한 수씩 놓아 볼 수 있게 한다. 계산만 한다.
//
// 악수 하나에 참고도가 두 개 나온다.
//   better  더 좋은 수순. 악수를 두기 전 국면에서 시작하고, 1은 악수를 둔 쪽이 둔다
//   worse   악수가 나쁜 까닭. 악수를 둔 뒤 국면에서 시작하고, 1은 상대가 둔다
// 저마다 이렇게 생겼다.
//   moves      놓는 돌들 [{ x, y, color }]. moves[0]이 번호 1이다
//   positions  positions[n]은 n번까지 놓은 국면. positions[0]은 시작하는 국면
//   next       다 놓은 다음에 둘 차례인 색

import { opponent, playMove } from "./rules.js";

const NEAR = 4;     // 앞에 둔 수에서 4줄 안에 있거나
const AROUND = 3;   // 중심에서 3줄 안에 있으면 이어지는 수로 본다.
const FAR = 5;      // 다만 중심에서 5줄보다 멀리 가지는 않는다
const LONGEST = 10; // 참고도 하나에 놓는 돌의 수. 뒤로 갈수록 덜 읽은 수라서 믿기 어렵다

// 두 자리가 몇 줄 떨어져 있는지. 가로와 세로 가운데 먼 쪽
export function distance(a, b) {
  return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
}

// 엔진의 예상 수순은 한 곳이 끝나면 상관없는 먼 곳으로 옮겨 간다. 배울 것은 centers 둘레에 있으므로 거기까지만 남긴다.
function keepTogether(line, centers) {
  const kept = [];
  for (const move of line.slice(0, LONGEST)) {
    const isWithin = (places, limit) => places.some((place) => distance(place, move) <= limit);
    if (move.pass || !isWithin(centers, FAR) || !(isWithin(kept, NEAR) || isWithin(centers, AROUND))) break;
    kept.push(move);
  }
  return kept;
}

// position에서 color부터 번갈아 line을 둔다. centers는 수순의 중심이 되는 자리들
function makeVariation(position, color, line, centers) {
  const moves = [];
  const positions = [position];
  for (const { x, y } of keepTogether(line, centers.filter((place) => place && !place.pass))) {
    const move = { x, y, color: moves.length % 2 === 0 ? color : opponent(color) };
    const result = playMove(positions.at(-1), move);
    if (!result.ok) break;
    moves.push(move);
    positions.push(result.position);
  }
  return { moves, positions, next: moves.length % 2 === 0 ? color : opponent(color) };
}

// number번째 수의 참고도를 만들 수 있는지. 그 수의 앞뒤 국면에서 엔진이 찾은 수가 있어야 한다
export function canStudy(readings, number) {
  return [readings[number - 1], readings[number]].every((reading) => reading?.candidates.length > 0);
}

// number번째 수(악수)의 참고도 두 개. 만들 수 없으면 null
export function makeStudy(positions, readings, number) {
  if (!canStudy(readings, number)) return null;
  const { color } = positions[number].lastMove;
  const best = readings[number - 1].candidates[0].line;
  const reply = readings[number].candidates[0].line;
  return {
    // 좋은 수순은 다른 곳을 몇 수 교환해 두고 정작 급한 곳으로 가기도 한다.
    // 급한 곳은 악수를 두었을 때 상대가 달려가는 곳이므로, 거기까지는 이어지는 것으로 본다.
    better: makeVariation(positions[number - 1], color, best, [best[0], reply[0]]),
    worse: makeVariation(positions[number], opponent(color), reply, [reply[0]]),
  };
}
