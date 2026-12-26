// 수 하나를 가르칠 자료를 모은다: 참고도 두 개의 수순과 설명, 누구 집이 될지. 계산만 한다.

import { kindOf, makeStudy } from "./variation.js";
import { findReasons, markLand } from "./reasons.js";
import { shapeOf } from "./shape.js";
import { explain } from "./teacher.js";

// before, after     그 수를 두기 전과 둔 뒤의 국면
// readings          { before, after }  그 두 국면을 읽은 결과
// item              judge.js의 판정
// other             견주어 볼 다른 곳에 두었을 때 { lead, line }. 악수면 쓰지 않는다. 견줄 곳이 없으면 null
// owners            두 참고도의 끝에서 누구 땅인지. reasons.js의 설명. 아직 모르면 null
// next              실전에서 다음에 둔 수의 판정. 없으면 null
// missed, asked, waiting  teacher.js의 설명
// 돌려주는 것
//   real      그 수에 등급을 더한 것
//   pictures  그림들. 먼저 보여 줄 것부터. 견줄 곳이 없으면 하나, 아니면 둘이다. 저마다 수순(variation.js)에 다음을 더한 것
//     title      그림의 이름
//     tone       "good" | "bad" | "plain"  나에게 좋은 그림인지
//     text       설명과 그 결론(point)
//     triangles  설명에서 △라고 부른 돌들 [{ x, y, color }]
//     squares    설명에서 말한 곳이 누구 집이 될지 [{ x, y, color }]
export function makeLesson({ before, after, readings, item, other = null, owners, next = null, missed, asked = false, waiting = false }) {
  const kind = kindOf(item.grade);
  const study = makeStudy({ before, after, readings, kind, other });
  const reasons = findReasons({ before, after, study, owners });
  const texts = explain({
    item,
    study,
    reasons,
    shapes: { played: shapeOf(before, item.move), better: shapeOf(before, study.better.moves[0]) },
    leads: { before: readings.before.lead, after: readings.after.lead, other: other?.lead },
    next,
    missed,
    asked,
    waiting,
  });
  const makePicture = (name) => {
    const { title, text, point, stones, areas } = texts[name];
    const tone = kind === "fine" ? "plain" : name === "better" ? "good" : "bad";
    const squares = areas.length > 0 ? markLand(study[name], owners[name], areas) : [];
    return { ...study[name], title, tone, text, point, triangles: stones, squares };
  };
  const order = kind === "fine" ? ["worse", "better"] : ["better", "worse"];
  return {
    real: { ...item.move, grade: item.grade },
    pictures: order.filter((name) => kind === "bad" || name === study.played || other).map(makePicture),
  };
}
