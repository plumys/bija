// 지금 무엇을 하고 있는지, 무엇이 문제이고 어떻게 하면 되는지 알려 주는 말들. 분석과 계가, 질문하기가 함께 쓴다.
// 계가할 때는 바둑판 위의 좁은 띠에 적으므로, 제목과 설명을 저마다 짧은 한 줄로 쓴다.

import { DownloadError, EngineLost, NETWORKS } from "./engine.js";
import { EngineChanged } from "./review.js";

export const megabytes = (network) => `${Math.round(NETWORKS[network].size / 1e6)}MB`;

// 알림 상자를 채운다.
//   title   제목
//   detail  덧붙이는 설명
//   ratio   어디까지 했는지. 0~1
//   button  단추에 적을 말. 없으면 단추를 감춘다
export function fillNotice(box, { title, detail = "", ratio, button = "" }) {
  const [first, second] = box.querySelectorAll("p");
  first.textContent = title;
  second.textContent = detail;
  const progress = box.querySelector("progress");
  progress.hidden = ratio === undefined;
  progress.value = ratio ?? 0;
  const action = box.querySelector("button");
  action.hidden = !button;
  action.textContent = button;
}

export function describeDownload(ratio) {
  return { title: `신경망을 내려받는 중 · ${Math.round(ratio * 100)}%`, detail: "처음 한 번만 받으면 돼요.", ratio };
}

// 무엇이 문제이고 어떤 단추를 보여 줄지. startOver면 단추를 눌렀을 때 읽은 것을 버리고 처음부터 한다.
export function describeProblem(error) {
  const button = "다시 시도";
  if (error instanceof DownloadError) return { title: "신경망을 내려받지 못했어요", detail: "인터넷 연결을 확인해 주세요.", button };
  if (error instanceof EngineChanged) { // EngineLost의 하나이므로 먼저 가려낸다
    return {
      title: "이어서 분석하지 못했어요",
      detail: "앞에서 읽던 방식으로 엔진을 켤 수 없어요. 껐다가 다시 켜 보고, 그래도 같으면 처음부터 다시 읽어 주세요.",
      button: "처음부터 다시",
      startOver: true,
    };
  }
  if (error instanceof EngineLost) return { title: "엔진이 자꾸 멈춰요", detail: "또 멈추면 껐다가 켜 주세요.", button };
  return { title: "엔진을 켜지 못했어요", detail: `(${error.message})`, button };
}
