// 알림 상자. 지금 무엇을 하고 있는지, 무엇이 문제이고 어떻게 하면 되는지 알려 준다. 분석과 계가가 함께 쓴다.

import { DownloadError, EngineLost, NETWORKS } from "./engine.js";
import { EngineChanged } from "./review.js";

export const megabytes = (network) => `${Math.round(NETWORKS[network].size / 1e6)}MB`;

// 상자를 채운다.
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

// 무엇이 문제이고(detail) 어떤 단추(button)를 보여 줄지. startOver면 단추를 눌렀을 때 읽은 것을 버리고 처음부터 한다.
export function describeProblem(error) {
  const button = "다시 시도";
  if (error instanceof DownloadError) return { detail: error.message, button };
  if (error instanceof EngineChanged) {
    return {
      detail: "앞에서 읽던 방식으로 엔진을 켤 수 없어서 이어 가지 못해요. 이 페이지를 새로 고쳐 보고, 그래도 같으면 처음부터 다시 읽어 주세요.",
      button: "처음부터 다시",
      startOver: true,
    };
  }
  if (error instanceof EngineLost) return { detail: "엔진이 자꾸 멈춰요. 다시 시도해도 같으면 이 페이지를 새로 고쳐 주세요.", button };
  return { detail: `엔진을 켜지 못했어요. (${error.message})`, button };
}
