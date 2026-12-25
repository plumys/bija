// 보안 설정을 덧붙이는 sw.js를 켠다. 처음 한 번은 새로고침해야 적용된다.
export async function turnOnIsolation() {
  if (window.crossOriginIsolated || !("serviceWorker" in navigator)) return;
  try {
    await navigator.serviceWorker.register("sw.js");
    await navigator.serviceWorker.ready;
  } catch {
    return; // 켜지 못해도 나머지는 계속한다
  }
  if (sessionStorage.getItem("reloaded")) return; // 끝없는 새로고침 막기
  sessionStorage.setItem("reloaded", "yes");
  location.reload();
  await new Promise(() => {}); // 새로고침될 때까지 기다린다
}
