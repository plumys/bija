// 사용자가 고른 설정. 이 기기에 저장되어 다음에 열 때도 남는다.
//   network  "strong" | "light"  신경망. engine.js의 NETWORKS
//   visits   수읽기 횟수. judge.js의 LEVELS
//   limits   악수와 좋은 수의 기준. judge.js의 DEFAULT_LIMITS

import { DEFAULT_LIMITS, DEFAULT_VISITS, LEVELS } from "./judge.js";

const KEY = "bija-settings";

// 악수와 좋은 수의 기준으로 고를 수 있는 집 수
export const STEPS = [0.5, 1, 1.5, 2, 3, 4, 5, 6, 7, 8, 10, 12, 15, 20, 30];

const ORDER = ["slip", "mistake", "blunder"]; // 손해가 작은 것부터

// 아쉬운 수가 악수보다, 악수가 큰 악수보다 늘 작아야 하므로 양 끝은 고를 수 없는 것이 있다.
// 반집은 엔진도 헷갈리는 차이라서 좋은 수의 기준으로 쓰지 않는다.
export function choices(name) {
  if (name === "good") return STEPS.slice(1);
  const place = ORDER.indexOf(name);
  return STEPS.slice(place, STEPS.length - (ORDER.length - 1 - place));
}

// 기준 하나를 바꾼 새 기준을 만든다. 순서가 뒤집히면 이웃한 기준을 한 칸씩 밀어 준다. 좋은 수의 기준은 따로 움직인다.
export function changeLimit(limits, name, value) {
  if (name === "good") return { ...limits, good: value };
  const places = ORDER.map((key) => STEPS.indexOf(key === name ? value : limits[key]));
  const place = ORDER.indexOf(name);
  for (let i = place + 1; i < ORDER.length; i++) places[i] = Math.max(places[i], places[i - 1] + 1);
  for (let i = place - 1; i >= 0; i--) places[i] = Math.min(places[i], places[i + 1] - 1);
  return { ...limits, ...Object.fromEntries(ORDER.map((key, i) => [key, STEPS[places[i]]])) };
}

// 저장된 글자를 설정으로 바꾼다. 없거나 망가졌으면 그 부분은 기본값을 쓴다.
export function parseSettings(text) {
  let saved = null;
  try {
    saved = JSON.parse(text);
  } catch {
    // 읽을 수 없는 값은 없는 것으로 본다
  }
  const { slip, mistake, blunder, good } = saved?.limits ?? {};
  const limits = { slip, mistake, blunder };
  const valid = ORDER.every((name, i) => choices(name).includes(limits[name]) && (i === 0 || limits[ORDER[i - 1]] < limits[name]));
  return {
    network: saved?.network === "light" ? "light" : "strong",
    visits: LEVELS.includes(saved?.visits) ? saved.visits : DEFAULT_VISITS,
    limits: { ...DEFAULT_LIMITS, ...(valid && limits), ...(choices("good").includes(good) && { good }) },
  };
}

export function loadSettings() {
  try {
    return parseSettings(localStorage.getItem(KEY));
  } catch {
    return parseSettings(null); // 저장소를 쓸 수 없는 브라우저
  }
}

export function saveSettings(settings) {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // 저장하지 못해도 지금 화면에서는 그대로 쓸 수 있다
  }
}
