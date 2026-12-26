// 판정(judge.js)을 화면에 적을 말로 바꾼다.

import { GRADES, isBad, rateChange } from "./judge.js";
import { BLACK } from "./rules.js";

const NONE = 0.5; // 손해가 이보다 작으면 거의 없다고 말한다

function rateText(item) {
  const change = rateChange(item);
  return change === "0%" ? "승률 변화 없음" : `승률 ${change}`; // "승률 0%"라고 적으면 이길 수 없다는 말로 보인다
}

// 다시 확인하기 전에는 "약"을 붙이고 소수점 아래를 적지 않는다
const amount = (points, checked) => (checked ? points.toFixed(1) : `${Math.round(points)}`);

// 판정 하나를 세 줄로 적는다: "흑 악수"(name), "7.2집 손해"(headline), "승률 −60%"(detail)
//   number  몇 번째 수인지. 질문하기에서 물어본 수면 null
// 돌려주는 것에는 다음도 있다
//   basis   무엇과 견준 집 수인지. 좋은 수에만 적고, 나머지는 빈 글
//   grade   등급. judge.js의 판정과 같다
//   tone    "bad"면 붉은색으로, "good"이면 파란색으로 적는다. 아니면 null
//   figure  headline이 숫자이므로 크게 적는다는 뜻. 늘 true
export function describeVerdict(item, number = null) {
  const { move, grade, loss, gain, checked } = item;
  const about = checked ? "" : "약 ";
  const isFine = number === null && !grade; // 물어본 수에는 보통 수라도 좋은지 나쁜지 답해야 한다
  const kind = GRADES[grade] ?? (!isFine ? !move.pass && `${number}수` : loss < NONE ? "좋은 자리" : "둘 만한 자리");
  return {
    grade,
    figure: true,
    tone: isBad(grade) ? "bad" : grade === "good" || (isFine && loss < NONE) ? "good" : null,
    name: [move.color === BLACK ? "흑" : "백", kind, move.pass && "한 수 쉼"].filter(Boolean).join(" "),
    basis: grade === "good" ? "다른 곳보다" : "",
    headline: grade === "good" ? `${about}${amount(gain, checked)}집 이득` : loss < NONE ? "손해 거의 없음" : `${about}${amount(loss, checked)}집 손해`,
    detail: rateText(item),
  };
}

// 목록에 적을 짧은 말: "−7.2집", "+3.1집", "약 −3집"
export function shortScore({ grade, loss, gain, checked }) {
  const [sign, points] = grade === "good" ? ["+", gain] : ["−", loss];
  return `${checked ? "" : "약 "}${sign}${amount(points, checked)}집`;
}
