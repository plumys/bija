// 참고도의 수순을 만든다. 엔진이 찾은 예상 수순을 다듬어 한 수씩 놓아 볼 수 있게 한다. 계산만 한다.
//
// 수 하나에 그림이 두 개 나온다. 하나는 그 수를 둔 다음의 진행이고, 하나는 다른 곳에 두었을 때의 진행이다.
// 둘 가운데 나은 쪽을 better, 못한 쪽을 worse라고 부른다. 그래서 수의 종류(kind)에 따라 자리가 바뀐다.
//   "bad"   악수         better는 다른 곳(더 좋은 수순), worse는 그 수 다음(악수가 나쁜 까닭)
//   "good"  좋은 수      better는 그 수 다음(좋은 까닭), worse는 다른 곳(다른 곳에 두었다면)
//   "fine"  그 밖의 수   better는 다른 곳(엔진의 추천), worse는 그 수 다음. 둘이 비슷하다
// 그 수 다음의 그림에서는 1을 상대가 두고, 다른 곳의 그림에서는 1을 그 수를 둔 사람이 둔다.
//
// 그림은 저마다 이렇게 생겼다.
//   moves      놓는 돌들 [{ x, y, color }]. moves[0]이 번호 1이다
//   positions  positions[n]은 n번까지 놓은 국면. positions[0]은 시작하는 국면
//   next       다 놓은 다음에 둘 차례인 색

import { isBad } from "./judge.js";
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

// 등급에 맞는 참고도의 종류
export const kindOf = (grade) => (isBad(grade) ? "bad" : grade === "good" ? "good" : "fine");

// 앞뒤 국면을 읽은 결과로 참고도를 만들 수 있는지. 양쪽에서 엔진이 찾은 수가 있어야 한다
export function canStudy(before, after) {
  return [before, after].every((reading) => reading?.candidates.length > 0);
}

// 수 하나의 참고도 두 개. 만들 수 없으면 null
//   before, after  그 수를 두기 전과 둔 뒤의 국면
//   readings       { before, after }  그 두 국면을 읽은 결과
//   kind           위의 설명
//   other          견주어 볼 다른 곳의 수순 { line }. 악수면 엔진의 첫 번째 추천을 쓰므로 보지 않는다. 견줄 곳이 없으면 null
// 돌려주는 것: { kind, better, worse }에, 그 수를 둔 다음의 그림이 어느 쪽인지(played: "better" | "worse")를 더한 것
export function makeStudy({ before, after, readings, kind, other = null }) {
  if (!canStudy(readings.before, readings.after)) return null;
  const move = after.lastMove;
  const isMistake = kind === "bad";
  const reply = readings.after.candidates[0].line;
  const instead = (isMistake ? readings.before.candidates[0] : other)?.line ?? [];
  // 다른 곳에 둔 수순은 몇 수를 교환해 두고 정작 급한 곳으로 가기도 한다. 거기까지는 이어지는 것으로 본다.
  // 악수에서는 악수를 두었을 때 상대가 달려가는 곳이, 좋은 수에서는 그 수를 둔 바로 그 자리가 급한 곳이다.
  const elsewhere = makeVariation(before, move.color, instead, [instead[0], isMistake ? reply[0] : move]);
  // 잘 둔 수라면 상대는 먼 곳으로 손을 돌리기도 한다. 그 뒤는 이 수와 상관없으므로 손을 돌린 곳까지만 보여 준다
  const turnsAway = !isMistake && !move.pass && !reply[0].pass && distance(reply[0], move) > FAR;
  const onward = makeVariation(after, opponent(move.color), turnsAway ? reply.slice(0, 1) : reply, [reply[0], !isMistake && move]);
  return kind === "good"
    ? { kind, played: "better", better: onward, worse: elsewhere }
    : { kind, played: "worse", better: elsewhere, worse: onward };
}
