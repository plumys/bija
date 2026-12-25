// 계가. 어느 자리가 누구 땅이 될지 읽은 것으로 흑과 백의 집을 센다. 계산만 하고 화면과 엔진은 건드리지 않는다.
//
// 땅(owners)은 361개의 수다. 왼쪽 위부터 한 줄씩 적는다. 100이면 틀림없는 흑 땅, -100이면 틀림없는 백 땅이고,
// 0에 가까울수록 누구 땅이 될지 모르는 자리다. 이것을 사람이 계가하듯이 네 가지로 나누어 센다.
//   확정가   거의 바뀌지 않을 자리. 큰 네모를 그리고 한 집으로 센다. 그 안에 있는 상대 돌은 죽은 돌이다
//   세력집   아직 바뀔 수 있는 자리. 기운 만큼만 센다. 60만큼 기울었으면 0.6집
//   잡은 돌  따낸 돌과 죽은 돌. 하나에 한 집
//   덤       백에게 더한다

import { BLACK, EMPTY, SIZE, WHITE, opponent } from "./rules.js";

const SURE = 80;    // 이만큼 기울면 확정가로 본다. 끝난 판을 세어 보니 실제 결과와 꼭 맞았다
const LIKELY = 30;  // 이만큼은 기울어야 세력으로 보고 작은 네모를 그린다

// 끝난 판에서는 엔진의 어림보다 실제로 센 것이 정확하다. 남은 세력집이 이보다 적고 둘이 한 집 안으로 비슷하면 센 것을 믿는다.
const SETTLED = 10;

// 엔진이 읽은 것에서 계가에 쓸 것만 추린다. 땅은 정수로 적어서 보관할 자리를 아낀다.
export function toLand({ lead, winRate, owners }) {
  return { lead, winRate, owners: Int8Array.from(owners, (value) => Math.round(value * 100)) };
}

// position  국면
// land      lead(흑이 앞선 집. 엔진의 어림)와 owners(땅)
// rules     engine-input.js의 gameRules
// 돌려주는 것
//   lead          흑이 앞선 집. 음수면 백이 앞섰다. 두 total의 차이와 꼭 같다
//   black, white  { total: 모두 몇 집, sure: 확정가, maybe: 세력집, taken: 잡은 돌, komi: 덤 }
//   marks         네모를 그릴 자리들 [{ x, y, color, sure }]
export function countTerritory({ board, captured }, { lead, owners }, { rules, given: komi }) {
  const sides = {
    [BLACK]: { sure: 0, hope: 0, taken: captured[BLACK] },
    [WHITE]: { sure: 0, hope: 0, taken: captured[WHITE] },
  };
  const marks = [];
  owners.forEach((value, i) => {
    const [x, y] = [i % SIZE, Math.floor(i / SIZE)];
    const stone = board[y][x];
    const color = value > 0 ? BLACK : WHITE; // 이 자리가 기운 쪽
    const lean = Math.abs(value);
    if (stone === color) {
      // 살아 있는 돌. 잡힐 수도 있는 만큼은 상대의 세력이다
      if (lean < SURE) sides[opponent(color)].hope += (100 - lean) / 100;
      return;
    }
    const side = sides[color];
    if (lean >= SURE) {
      side.sure += 1;
      if (stone !== EMPTY) side.taken += 1;
    } else {
      // 상대 돌이 있는 자리라면 잡았을 때 집과 돌, 두 집이 된다
      side.hope += (stone === EMPTY ? 0 : 1) + lean / 100;
    }
    if (lean >= LIKELY) marks.push({ x, y, color, sure: lean >= SURE });
  });

  const [black, white] = [sides[BLACK], sides[WHITE]];
  const hope = black.hope + white.hope;
  const solid = black.sure + black.taken - white.sure - white.taken; // 확실한 것만 세었을 때 흑이 앞선 집. 덤은 빼지 않았다
  // 중국룰은 판 위의 돌도 세기 때문에 이렇게 센 것과 한 집쯤 다를 수 있다. 그래서 엔진의 어림을 그대로 따른다
  const settled = rules !== "chinese" && hope < SETTLED && Math.abs(solid - komi - lead) < 1;
  // 집은 하나씩 세므로 엔진의 어림도 셀 수 있는 수로 맞춘다. 덤이 6.5집이면 차이는 5.5집, 6.5집처럼만 나온다
  const gap = settled ? 0 : Math.round(lead + komi) - solid;

  // 세력집은 두 쪽의 차이가 gap이 되게 나눈다. 0보다 작아지지는 않는다
  black.maybe = Math.max(0, gap, Math.round((hope + gap) / 2));
  white.maybe = black.maybe - gap;
  const add = ({ sure, maybe, taken }, extra) => ({ total: sure + maybe + taken + extra, sure, maybe, taken, komi: extra });
  return { lead: solid + gap - komi, black: add(black, 0), white: add(white, komi), marks };
}
