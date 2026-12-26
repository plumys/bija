// 바둑판 위의 띠. 평소에는 두 사람의 이름과 형세를, 계가를 켜면 흑과 백이 몇 집일지를 적는다. 네모를 그리는 일은 app.js가 한다.
// 세는 방법은 count.js에 있다. 땅은 분석할 때 함께 읽어 두고(review.js), 없는 장면은 그때 읽는다(desk.js).
//
// 여기서 장면(scene)은 지금 바둑판에 보이는 것이다. app.js의 sceneOf가 만든다.
//   position, color, rules  국면과 다음에 둘 색, 규칙
//   number                  기보의 몇 수째인지. 참고도나 질문하기, 직접 두어 보는 판이면 null

import { countTerritory, toLand } from "./count.js";
import { describeWait, retry } from "./desk.js";
import { percent, quickOf } from "./judge.js";
import { stoneIcon } from "./svg.js";

const element = (id) => document.getElementById(id);
const status = element("status");

const lands = new WeakMap(); // 기보에 없는 장면들의 땅. 국면 → count.js의 toLand
let on = false;              // 계가를 켰는지
let filled = false;          // 켠 뒤로 숫자를 한 번이라도 보여 주었는지

export const isCounting = () => on;

export function switchCount(turnOn) {
  on = turnOn;
  filled = false;
}

const landOf = ({ position, number }, review) => (review && number !== null ? review.landAt(number) : lands.get(position)) ?? null;

// 장면을 계가한 결과. count.js의 countTerritory에 흑의 승률을 더한 것. 계가하고 있지 않거나 아직 읽지 않았으면 null
export function countOf(scene, review) {
  const land = on ? landOf(scene, review) : null;
  return land && { ...countTerritory(scene.position, land, scene.rules), winRate: land.winRate };
}

// 계가하려면 읽어야 할 것. reader.js의 부탁(wish). 읽을 것이 없으면 null
// onRead는 땅을 새로 읽었다고 알리는 함수
export function countWish(scene, review, { network, visits, onRead }) {
  if (!on || landOf(scene, review)) return null;
  const { position, color, rules, number } = scene;
  const onAnswer = (answer) => {
    if (review && number !== null) review.lands[number] = toLand(answer);
    else lands.set(position, toLand(answer));
    onRead();
  };
  return { position, color, rules, visits: quickOf(visits), network, onAnswer };
}

const leadText = (lead) => (Math.abs(lead) < 0.5 ? "팽팽한 형세" : `${lead > 0 ? "흑" : "백"} ${Math.abs(lead).toFixed(1)}집 앞섬`);

// 계가하지 않을 때는 이렇게 적는다.
//   names   첫째 줄. 흑과 백의 이름 [흑, 백]. 기보가 없으면 null
//   lead    둘째 줄의 앞에 적을 집 차이. 아직 모르면 null
//   detail  둘째 줄에 적을 것
export function drawScore(count, { names, lead, detail }) {
  element("count-toggle").setAttribute("aria-pressed", on);
  const wait = on && !count ? describeWait() : null;
  element("count-go").hidden = !wait?.button;
  element("count-go").textContent = wait?.button ?? "";
  // 금방 읽으므로, 그동안 앞 장면의 숫자를 흐리게 남겨 둔다
  const fading = Boolean(wait?.brief && filled);
  element("score").classList.toggle("fading", fading);
  if (fading) return;
  element("score").classList.toggle("counted", Boolean(count));
  if (count) {
    filled = true;
    fillCount(count);
    return;
  }
  if (wait) {
    status.textContent = wait.title;
    element("status-detail").textContent = wait.detail ?? "";
    return;
  }
  if (names) fillSides(names);
  else status.replaceChildren();
  const strong = document.createElement("strong");
  strong.textContent = lead === null ? "" : leadText(lead);
  element("status-detail").replaceChildren(strong, lead !== null && detail ? " · " : "", detail);
}

// 첫째 줄에 흑과 백을 나란히 적는다
function fillSides(texts) {
  status.replaceChildren(...texts.flatMap((text, i) => {
    const side = document.createElement("span");
    side.append(stoneIcon(i === 0 ? "black" : "white"), text);
    return [side, " "];
  }));
}

function fillCount({ lead, black, white, winRate }) {
  fillSides([`${black.total}집`, `${white.total}집`]);
  const rate = percent(winRate);
  // 앞선 쪽의 승률을 적는다. 팽팽하면 흑의 승률
  const isWhite = lead <= -0.5;
  element("status-detail").textContent = `${leadText(lead)} · ${isWhite ? "백" : "흑"} 승률 ${isWhite ? 100 - rate : rate}%`;
}

export function setUpCount() {
  element("count-go").addEventListener("click", retry);
}
