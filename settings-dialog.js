// 설정 창. 고르는 즉시 적용되고 저장된다.

import { DEFAULT_LIMITS } from "./judge.js";
import { pointsText } from "./kifu.js";
import { changeLimit, choices, saveSettings } from "./settings.js";

// settings의 내용을 바로 고치고 onChange를 부른다. 돌려주는 함수를 부르면 창이 열린다.
export function setUpSettings(settings, onChange) {
  const dialog = document.getElementById("settings");
  const networks = dialog.querySelectorAll("[name=network]");
  const selects = Object.fromEntries(
    Object.keys(DEFAULT_LIMITS).map((name) => [name, document.getElementById(`limit-${name}`)]),
  );

  function draw() {
    for (const name in selects) selects[name].value = settings.limits[name];
    for (const network of networks) network.checked = network.value === settings.network;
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
  document.getElementById("default-limits").addEventListener("click", () => change({ limits: { ...DEFAULT_LIMITS } }));

  // 창 바깥의 어두운 곳을 눌러도 닫힌다
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  });

  return () => {
    draw();
    dialog.showModal();
  };
}
