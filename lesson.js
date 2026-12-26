// 악수 하나를 가르칠 자료를 모은다: 참고도 두 개의 수순과 설명, 누구 집이 될지. 계산만 한다.

import { makeStudy } from "./variation.js";
import { findReasons, markLand } from "./reasons.js";
import { explain } from "./teacher.js";

// positions, readings  국면들과 그것을 읽은 결과
// owners               두 참고도의 끝에서 누구 땅인지. reasons.js의 설명. 아직 모르면 null
// item, next           이 수와 다음 수의 판정. next는 없으면 null
// missed, waiting      teacher.js의 설명
// 돌려주는 것
//   real           실전에서 둔 수에 등급을 더한 것
//   better, worse  수순(variation.js)에 설명(text)과 그 결론(point), 그림에 표시할 것을 더한 것
//     triangles  설명에서 △라고 부른 돌들 [{ x, y, color }]
//     squares    설명에서 말한 곳이 누구 집이 될지 [{ x, y, color }]
export function makeLesson({ positions, readings, owners, item, next, missed, waiting }) {
  const { number, move, grade } = item;
  const study = makeStudy(positions, readings, number);
  const reasons = findReasons(study, owners);
  const leads = { before: readings[number - 1].lead, after: readings[number].lead };
  const texts = explain({ item, study, reasons, leads, next, missed, waiting });
  const makeDiagram = (name) => {
    const { text, point, stones, areas } = texts[name];
    const { board } = study[name].positions[0];
    return {
      ...study[name],
      text,
      point,
      triangles: stones.map(({ x, y }) => ({ x, y, color: board[y][x] })),
      squares: areas.length > 0 ? markLand(study[name], owners[name], areas) : [],
    };
  };
  return { real: { ...move, grade }, better: makeDiagram("better"), worse: makeDiagram("worse") };
}
