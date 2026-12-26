// 참고도를 그리는 데 모자란 것을 엔진에게 물어 채운다. 분석(review.js)과 질문하기(question.js)가 함께 쓴다.
//
// read(position, color, deep)는 국면 하나를 읽어 주는 함수다. deep이면 깊이, 아니면 빠르게 읽는다. 땅(owners)도 함께 알려 준다.
// 그 사이에 그만두었으면 null을 돌려준다.

import { rivalOf } from "./judge.js";
import { opponent, playMove } from "./rules.js";

// 둔 수(move)와 견주어 볼 다른 곳에 두면 어떻게 되는지 깊이 읽는다.
// before, reading  그 수를 두기 전의 국면과 그것을 읽은 결과
// 돌려주는 것: { x, y, lead, winRate, line }. 견줄 곳이 없으면 null, 그만두었으면 undefined
export async function readOther(before, reading, move, read) {
  const rival = rivalOf(move, reading);
  const result = rival && playMove(before, { x: rival.x, y: rival.y, color: move.color });
  if (!result?.ok) return null;
  const answer = await read(result.position, opponent(move.color), true);
  if (!answer) return undefined;
  const { x, y } = rival;
  return { x, y, lead: answer.lead, winRate: answer.winRate, line: [{ x, y }, ...(answer.candidates[0]?.line ?? [])] };
}

// 두 참고도(variation.js의 makeStudy)를 끝까지 두면 누구 땅이 될지 읽는다. 견주어 보면 왜 좋고 나쁜지 알 수 있다.
// 돌려주는 것: reasons.js의 owners. 그만두었으면 null
export async function readEnds(study, read) {
  const owners = {};
  for (const name of ["better", "worse"]) {
    const { positions, next } = study[name];
    const answer = await read(positions.at(-1), next, false);
    if (!answer) return null;
    owners[name] = answer.owners;
  }
  return owners;
}
