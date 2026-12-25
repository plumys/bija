const NAMES = {
  webgpu: ["WebGPU", "그래픽 칩으로 신경망을 빠르게 계산"],
  jspi: ["JSPI", "katago-web의 권장 방식에 필요"],
  threads: ["여러 일꾼 (WASM 스레드)", "CPU 여러 개로 나눠 계산"],
  simd: ["묶음 계산 (WASM SIMD)", "CPU로 여러 숫자를 한 번에 계산"],
};
const TIME_LIMIT = 20000; // 20초 안에 끝나지 않으면 멈춘 것으로 본다

const verdict = document.getElementById("verdict");
const list = document.getElementById("results");
const copyButton = document.getElementById("copy");
const reportBox = document.getElementById("report");

// 보안 설정을 덧붙이는 sw.js를 켠다. 처음 한 번은 새로고침해야 적용된다.
async function turnOnIsolation() {
  if (window.crossOriginIsolated || !("serviceWorker" in navigator)) return;
  try {
    await navigator.serviceWorker.register("sw.js");
    await navigator.serviceWorker.ready;
  } catch {
    return; // 켜지 못해도 나머지 검사는 계속한다
  }
  if (sessionStorage.getItem("reloaded")) return; // 끝없는 새로고침 막기
  sessionStorage.setItem("reloaded", "yes");
  location.reload();
  await new Promise(() => {}); // 새로고침될 때까지 기다린다
}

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

const report = [
  "bija 기능 검사",
  ...Object.keys(NAMES).map((id) => `${results[id].ok ? "O" : "X"} ${id}: ${results[id].detail}`),
  "브라우저: " + navigator.userAgent,
].join("\n");
reportBox.textContent = report;
copyButton.disabled = false;

copyButton.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(report);
    copyButton.textContent = "복사했어요";
  } catch {
    reportBox.hidden = false; // 복사가 막히면 직접 고를 수 있게 글을 보여 준다
    copyButton.textContent = "아래 글을 길게 눌러 복사하세요";
  }
});
