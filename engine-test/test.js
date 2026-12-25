import { turnOnIsolation } from "./isolation.js";
import { showReport } from "./report.js";

const NAMES = {
  webgpu: ["WebGPU", "그래픽 칩으로 신경망을 빠르게 계산"],
  jspi: ["JSPI", "katago-web의 권장 방식에 필요"],
  threads: ["여러 일꾼 (WASM 스레드)", "CPU 여러 개로 나눠 계산"],
  simd: ["묶음 계산 (WASM SIMD)", "CPU로 여러 숫자를 한 번에 계산"],
};
const TIME_LIMIT = 20000; // 20초 안에 끝나지 않으면 멈춘 것으로 본다

const verdict = document.getElementById("verdict");
const list = document.getElementById("results");

// 검사를 돌리고 { webgpu: { ok, detail }, ... } 모양으로 결과를 모은다.
function runChecks() {
  return new Promise((resolve) => {
    const results = {};
    const worker = new Worker("worker.js", { type: "module" });
    const finish = (reason) => {
      clearTimeout(timer);
      worker.terminate();
      for (const id in NAMES) {
        results[id] ??= { ok: false, detail: reason };
      }
      resolve(results);
    };
    const timer = setTimeout(() => finish("20초 안에 끝나지 않음"), TIME_LIMIT);
    worker.onerror = (event) => finish("일꾼이 멈춤: " + (event.message || "이유 모름"));
    worker.onmessage = ({ data }) => {
      if (data.done) return finish("결과 없음");
      results[data.id] = { ok: data.ok, detail: data.detail };
    };
  });
}

function decide({ webgpu, jspi, threads, simd }) {
  if (webgpu.ok && jspi.ok && threads.ok) return "katago-web의 권장 방식을 시험해 볼 수 있어요.";
  if (webgpu.ok) return "그래픽 칩은 쓸 수 있어요. katago-web의 권장 방식 대신 다른 WebGPU 방식을 시험하면 됩니다.";
  if (threads.ok && simd.ok) return "그래픽 칩은 못 쓰지만, CPU로 계산하는 방식을 시험해 볼 수 있어요.";
  return "이 브라우저에서는 엔진이 안 되거나 아주 느릴 수 있어요.";
}

await turnOnIsolation();
const results = await runChecks();

for (const [id, [name, meaning]] of Object.entries(NAMES)) {
  const item = document.createElement("li");
  const mark = document.createElement("span");
  const title = document.createElement("strong");
  const detail = document.createElement("small");
  mark.textContent = results[id].ok ? "✅" : "❌";
  title.textContent = name;
  detail.textContent = `${meaning} — ${results[id].detail}`;
  item.append(mark, title, detail);
  list.append(item);
}
verdict.textContent = decide(results);

showReport([
  "bija 기능 검사",
  ...Object.keys(NAMES).map((id) => `${results[id].ok ? "O" : "X"} ${id}: ${results[id].detail}`),
  "브라우저: " + navigator.userAgent,
].join("\n"));
