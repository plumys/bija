// 설정 창. 고르는 즉시 적용되고 저장된다.

import { DEFAULT_LIMITS, DEFAULT_VISITS, LEVELS } from "./judge.js";
import { pointsText } from "./kifu.js";
import { changeLimit, choices, saveSettings } from "./settings.js";

// 수읽기 횟수 옆에 덧붙일 말
const HINTS = { [LEVELS[0]]: " · 빠르게", [DEFAULT_VISITS]: " · 보통", [LEVELS.at(-1)]: " · 강력한 PC" };

// settings의 내용을 바로 고치고 onChange를 부른다. 돌려주는 함수를 부르면 창이 열린다.
// onClear는 보관한 것을 모두 지우기로 했을 때 부른다.
export function setUpSettings(settings, onChange, onClear) {
  const dialog = document.getElementById("settings");
  const networks = dialog.querySelectorAll("[name=network]");
  const visits = document.getElementById("visits");
  const selects = Object.fromEntries(
    Object.keys(DEFAULT_LIMITS).map((name) => [name, document.getElementById(`limit-${name}`)]),
  );

  function draw() {
    for (const name in selects) selects[name].value = settings.limits[name];
    for (const network of networks) network.checked = network.value === settings.network;
    visits.value = settings.visits;
  }

  function change(changes) {
    Object.assign(settings, changes);
    saveSettings(settings);
    draw();
    onChange();
  }

  for (const [name, select] of Object.entries(selects)) {
    for (const step of choices(name)) select.append(new Option(`${pointsText(step)} 이상`, step));
    select.addEventListener("change", () => change({ limits: changeLimit(settings.limits, name, Number(select.value)) }));
  }
  for (const network of networks) {
    network.addEventListener("change", () => change({ network: network.value }));
  }
  for (const level of LEVELS) visits.append(new Option(`${level}번${HINTS[level] ?? ""}`, level));
  visits.addEventListener("change", () => change({ visits: Number(visits.value) }));
  document.getElementById("default-limits").addEventListener("click", () => change({ limits: { ...DEFAULT_LIMITS } }));

  document.getElementById("clear").addEventListener("click", () => {
    if (!confirm("최근 기보와 분석, 신경망을 이 기기에서 모두 지울까요?\n\n되돌릴 수 없어요. 원래 기보 파일은 그대로 남아요.")) return;
    dialog.close();
    onClear();
  });

  // 창 바깥의 어두운 곳을 눌러도 닫힌다
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  });

  return () => {
    draw();
    dialog.showModal();
  };
}
