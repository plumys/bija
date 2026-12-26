// 엔진에게 그때그때 읽어 달라고 부탁하는 창구. 계가와 질문하기가 함께 쓴다.
// 분석하는 중이면 분석이 사이사이에 읽어 주고(review.js), 아니면 여기서 엔진을 켜서 읽는다(reader.js).

import { keepAwake } from "./awake.js";
import { describeDownload, describeProblem, megabytes } from "./notice.js";
import { NotDownloaded, Reader } from "./reader.js";

const IDLE = 60000; // 다 쓴 엔진은 1분 뒤에 끈다

let reader;               // Reader
let nextWish;             // 다음에 읽을 부탁을 알려 주는 함수. reader.js의 설명
let review;               // 열어 둔 기보의 분석을 알려 주는 함수. 없으면 null
let redraw;               // 화면을 다시 그린다
let problem = null;       // 읽지 못한 까닭 { title, detail, button }. 없으면 null
let mayDownload = false;  // 신경망을 내려받아도 좋다고 했는지
let closing = null;       // 다 쓴 엔진을 끌 시계

export function setUpDesk({ engine, ...callbacks }) {
  reader = new Reader(engine);
  ({ nextWish, review, redraw } = callbacks);
  // 다른 앱을 쓰는 동안에는 쉬고 있는 엔진이 메모리를 차지하지 않게 한다. 돌아와서 필요하면 다시 켠다
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && !reader.job) rest();
  });
}

// 읽을 것이 있으면 읽기 시작한다. 화면을 그릴 때마다 부른다.
export async function serve() {
  if (problem || reader.job || review()?.running || !nextWish()) return;
  clearTimeout(closing);
  const onChange = () => {
    keepAwake(reader.stage === "download" || reader.stage === "prepare"); // 오래 걸리는 동안 화면이 꺼지지 않게
    redraw();
  };
  try {
    await reader.run(nextWish, { mayDownload, onChange });
  } catch (error) {
    if (error instanceof NotDownloaded) {
      problem = { title: "신경망이 필요해요", detail: `처음 한 번 ${megabytes(error.network)}를 내려받아요.`, button: "내려받기" };
    } else {
      console.error(error);
      problem = describeProblem(error);
    }
    redraw();
  }
}

// 내려받아도 좋다고 했거나 다시 해 보기로 했다.
export function retry() {
  mayDownload = true;
  problem = null;
  redraw();
}

// 계가와 질문하기를 모두 끝냈다. 일하던 중이면 바로 그만두고, 쉬고 있던 엔진은 조금 더 켜 둔다. 금방 또 물으면 기다리지 않게 하려는 것이다.
export function finish() {
  if (reader.job) return rest();
  problem = null;
  mayDownload = false;
  clearTimeout(closing);
  closing = setTimeout(rest, IDLE);
}

// 읽던 것을 그만두고 엔진을 끈다. 분석을 시작할 때도 부른다.
export function rest() {
  clearTimeout(closing);
  if (reader.job) keepAwake(false);
  reader.close();
  problem = null;
  mayDownload = false;
}

// 아직 답이 없는 까닭. notice.js의 말들과 같은 모양이고, 금방 끝날 일이면 brief가 true다
export function describeWait() {
  if (problem) return problem;
  const analysis = review();
  if (analysis?.running && ["download", "prepare"].includes(analysis.phase)) return { title: "엔진을 준비하는 중" };
  if (reader.stage === "download") return describeDownload(reader.downloaded);
  if (reader.stage === "prepare") return { title: "엔진을 준비하는 중" };
  return { title: "읽는 중", brief: true };
}
