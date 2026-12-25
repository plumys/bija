// 우리 국면을 엔진(katago-web)이 알아듣는 모양으로 바꾼다. 계산만 하고 엔진은 부르지 않는다.

import { BLACK, EMPTY, SIZE, WHITE } from "./rules.js";

const NAMES = { [EMPTY]: null, [BLACK]: "black", [WHITE]: "white" };

// 기보에서 규칙과 덤을 정한다. 적혀 있지 않으면 흔히 쓰는 값으로 짐작한다.
//   rules   "korean" | "japanese" | "chinese"
//   komi    엔진에 넘길 덤
//   given   사람이 말하는 덤. 중국룰 접바둑에서만 komi와 다르다
//   guessed 덤이 기보에 없어서 짐작했으면 true
export function gameRules(kifu) {
  const known = ["korean", "japanese", "chinese"].includes(kifu.rules);
  // 미국(AGA), 뉴질랜드, 잉씨 규칙은 중국룰처럼 돌과 집을 함께 센다
  const area = /aga|nz|new zealand|ing|goe|tromp|area/i.test(kifu.rules ?? "");
  const rules = known ? kifu.rules : area ? "chinese" : "korean";

  const handicap = kifu.setup.filter((stone) => stone.color === BLACK).length;
  const isHandicap = handicap >= 2 && kifu.firstColor === WHITE;
  const guessed = kifu.komi === null;
  const given = kifu.komi ?? (isHandicap ? 0.5 : rules === "chinese" ? 7.5 : 6.5);
  // 중국룰은 접바둑에서 놓은 돌 수만큼 백에게 돌려준다
  const komi = rules === "chinese" && isHandicap ? given + handicap : given;
  return { rules, komi, given, guessed };
}

// position: rules.js의 국면, color: 다음에 둘 색
//
// 수순은 일부러 넘기지 않는다. 까닭은 두 가지다.
// 1. "방금 둔 수니까 좋은 수겠지" 하는 선입견 없이 판만 보고 판단하게 된다.
// 2. 엔진은 집으로 세는 규칙(한국룰, 일본룰)에서 지금까지 둔 돌의 수로 덤을 맞추는데,
//    수순을 넘기면 마지막 5수만 세어 한 집씩 어긋난다. 넘기지 않으면 판 위의 돌을 센다.
//    그때 빠지는 것은 이미 따낸 돌뿐이므로 그만큼을 덤에 더해 주면 정확하다.
export function engineInput(position, color, { rules, komi }) {
  const { board, captured, ko } = position;
  const taken = rules === "chinese" ? 0 : captured[WHITE] - captured[BLACK];
  return {
    board: board.map((row) => row.map((stone) => NAMES[stone])),
    currentPlayer: NAMES[color],
    koPoint: ko && ko.color === color ? ko.y * SIZE + ko.x : undefined,
    moveHistory: [],
    rules,
    komi: komi + taken,
  };
}
