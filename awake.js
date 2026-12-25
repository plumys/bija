// 분석하는 동안 화면이 저절로 꺼지지 않게 한다. 화면이 꺼지면 아이폰은 분석도 멈춘다.

let lock = null;
let wanted = false;

async function request() {
  try {
    lock = await navigator.wakeLock?.request("screen");
    if (!wanted) lock?.release(); // 기다리는 사이에 필요 없어졌다
  } catch {
    // 저전력 모드 등에서는 거절된다. 분석은 그대로 할 수 있다
  }
}

export function keepAwake(on) {
  if (wanted === on) return;
  wanted = on;
  if (on) request();
  else lock?.release();
}

// 다른 앱에 다녀오면 풀리므로 돌아왔을 때 다시 부탁한다.
globalThis.document?.addEventListener("visibilitychange", () => {
  if (wanted && !document.hidden) request();
});
