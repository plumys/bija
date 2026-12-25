// 계가 화면. 지금 보는 장면에서 흑과 백이 몇 집일지 숫자로 보여 준다. 바둑판에 네모를 그리는 일은 app.js가 한다.
// 세는 방법은 count.js에 있다. 땅은 분석할 때 함께 읽어 두고(review.js), 없는 장면은 그때 읽는다(count-reader.js).

import { keepAwake } from "./awake.js";
import { countTerritory } from "./count.js";
import { CountReader, NotDownloaded } from "./count-reader.js";
import { percent } from "./judge.js";
import { describeDownload, describeProblem, fillNotice, megabytes } from "./notice.js";
import { LAND, squareIcon } from "./svg.js";

const element = (id) => document.getElementById(id);
const result = element("count-result");

let on = false;           // 계가를 켰는지
let filled = false;       // 켠 뒤로 숫자를 한 번이라도 보여 주었는지
let problem = null;       // 땅을 읽지 못한 까닭. notice.js의 fillNotice에 줄 것. 없으면 null
let mayDownload = false;  // 신경망을 내려받아도 좋다고 했는지

// panel.js가 알려 주는 것들
let reader;               // 땅을 읽어 줄 CountReader
let settings;
let redraw;               // 화면을 다시 그린다
let onRead;               // 땅을 새로 읽었다고 알린다

export const isCounting = () => on;

export function switchCount(turnOn) {
  on = turnOn;
  if (on) return;
  filled = false;
  mayDownload = false;
  stopReading();
}

// 하던 일을 그만두고 엔진을 돌려준다. 분석을 시작하거나 다른 앱으로 나갈 때도 부른다.
export function stopReading() {
  if (reader.job) keepAwake(false);
  reader.close();
  problem = null;
}

// number수 국면을 계가한 결과. count.js의 countTerritory에 흑의 승률을 더한 것.
// 계가하고 있지 않거나 아직 읽지 않은 국면이면 null
export function countAt(review, number) {
  const land = on ? review?.landAt(number) : null;
  return land && { ...countTerritory(review.positions[number], land, review.rules), winRate: land.winRate };
}

export function drawCount(review, number) {
  const toggle = element("count-toggle");
  toggle.hidden = !review;
  toggle.textContent = on ? "계가 끄기" : "계가";
  if (review) review.wish = on ? number : null;
  if (!on) return;

  const count = countAt(review, number);
  if (!count) readLand(review, number);
  const wait = count ? null : describeWait(review);
  const fading = Boolean(wait?.brief && filled); // 금방 읽으므로, 그동안 앞 장면의 숫자를 흐리게 남겨 둔다
  result.hidden = !count && !fading;
  result.classList.toggle("fading", fading);
  element("count-notice").hidden = !result.hidden;
  if (count) fillResult(count);
  else fillNotice(element("count-notice"), wait);
}

// 아직 셀 수 없는 까닭. 금방 끝날 일이면 brief가 true다
function describeWait(review) {
  if (problem) return problem;
  if (review.running && ["download", "prepare"].includes(review.phase)) return { title: "엔진이 준비되면 이 장면부터 읽어요" };
  if (reader.stage === "download") return describeDownload(reader.downloaded);
  if (reader.stage === "prepare") return { title: "엔진을 준비하는 중" };
  if (reader.job && !reader.stage) return { title: "", brief: true }; // 신경망이 있는지 알아보는 중. 눈 깜짝할 사이다
  return { title: "이 장면을 읽는 중", brief: true };
}

// 땅이 없는 장면을 읽는다. 화면을 그릴 때마다 불리므로, 읽고 있을 때는 어느 장면을 보고 있는지만 알려 준다.
async function readLand(review, number) {
  if (review.running || problem) return; // 분석하는 중에는 분석이 review.wish를 보고 읽어 준다
  if (reader.job) {
    reader.job.number = number;
    return;
  }
  const network = review.network ?? settings.network;
  const onChange = () => {
    keepAwake(reader.stage === "download" || reader.stage === "prepare"); // 오래 걸리는 동안 화면이 꺼지지 않게
    redraw();
  };
  try {
    await reader.read(review, number, { network, mayDownload, onChange, onRead });
  } catch (error) {
    if (error instanceof NotDownloaded) {
      const detail = `처음 한 번은 신경망 파일(${megabytes(network)})을 내려받아요. 와이파이에서 받는 게 좋아요.`;
      problem = { title: "계가하려면 신경망이 필요해요", detail, button: "내려받기" };
    } else {
      console.error(error);
      problem = { title: "이 장면을 읽지 못했어요", ...describeProblem(error) };
    }
    redraw();
  }
}

function fillResult({ black, white, winRate }) {
  filled = true;
  fillSide(element("count-black"), "black", black);
  fillSide(element("count-white"), "white", white);
  const rate = percent(winRate);
  element("rate-black").textContent = `흑 ${rate}%`;
  element("rate-white").textContent = `백 ${100 - rate}%`;
  element("rate-bar").style.width = `${rate}%`;
}

// 한쪽의 집. 앞의 네모는 바둑판에 그린 것과 같아서, 무엇을 센 수인지 알 수 있다.
function fillSide(box, color, { total, sure, maybe, taken, komi }) {
  box.querySelector("strong").textContent = `${total}집`;
  box.querySelector("ul").replaceChildren(
    makeItem(squareIcon(color, LAND.sure), `확정가 ${sure}`),
    makeItem(squareIcon(color, LAND.maybe), `세력집 ${maybe}`),
    makeItem(`잡은 돌 ${taken}`),
    ...(komi ? [makeItem(`덤 ${komi}`)] : []),
  );
}

function makeItem(...parts) {
  const item = document.createElement("li");
  item.append(...parts);
  return item;
}

export function setUpCount({ engine, ...callbacks }) {
  reader = new CountReader(engine);
  ({ settings, redraw, onRead } = callbacks);
  element("count-go").addEventListener("click", () => {
    mayDownload = true;
    problem = null;
    redraw();
  });
  // 다른 앱을 쓰는 동안에는 쉬고 있는 엔진이 메모리를 차지하지 않게 한다. 돌아와서 필요하면 다시 켠다
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && !reader.job) stopReading();
  });
}
