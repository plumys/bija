// 질문하기에서 물어본 수 하나의 답을 만든다. 분석이 악수와 좋은 수를 다룰 때와 같은 방법으로 읽고 판정하고 설명한다.
// 엔진을 부르는 일은 read에게 맡기고, 화면은 모른다.

import { isBad, isWorth, judge } from "./judge.js";
import { makeLesson } from "./lesson.js";
import { opponent } from "./rules.js";
import { readEnds, readOther } from "./study.js";
import { kindOf, makeStudy } from "./variation.js";

export const MOST = 5; // 답 하나를 만드느라 읽는 국면은 많아야 다섯이다

// before, after  물어본 수를 두기 전과 둔 뒤의 국면
// limits         judge.js의 DEFAULT_LIMITS
// read           study.js의 설명과 같다
// 돌려주는 것: { item, lesson }. 판정(judge.js)과 참고도(lesson.js). 참고도를 만들 수 없으면 lesson은 null. 그만두었으면 null
export async function answerQuestion({ before, after, limits, read }) {
  const move = after.lastMove;
  const first = await read(before, move.color, true);
  const second = first && (await read(after, opponent(move.color), true));
  if (!second) return null;
  const readings = { before: { ...first, deep: true }, after: { ...second, deep: true } };

  let item = judge(move, readings.before, readings.after, limits);
  let other = null;
  if (!isBad(item.grade)) {
    other = await readOther(before, readings.before, move, read);
    if (other === undefined) return null;
    item = judge(move, readings.before, readings.after, limits, other);
    // 분석에서는 누구나 두는 뻔한 수를 좋은 수로 치지 않지만, 물어본 사람에게는 그 수가 왜 꼭 필요한지 말해 준다
    if (!move.pass && isWorth(item, limits)) item.grade = "good";
  }

  const study = makeStudy({ before, after, readings, kind: kindOf(item.grade), other });
  if (!study) return { item, lesson: null };
  const owners = await readEnds(study, read);
  return owners && { item, lesson: makeLesson({ before, after, readings, item, other, owners, missed: limits.slip, asked: true }) };
}
