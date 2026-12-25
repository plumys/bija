// GitHub Pages는 여러 일꾼이 메모리를 함께 쓰는 데 필요한 보안 설정(헤더)을
// 보내 주지 않는다. 그래서 이 파일이 중간에서 응답에 설정을 덧붙인다.
// engine-test 폴더 안에서만 작동하므로 바둑판 페이지에는 영향이 없다.

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (event) => {
  if (new URL(event.request.url).origin !== self.location.origin) return;
  event.respondWith(addHeaders(event.request));
});

async function addHeaders(request) {
  const response = await fetch(request);
  if (response.status === 0) return response;
  const headers = new Headers(response.headers);
  headers.set("Cross-Origin-Opener-Policy", "same-origin");
  headers.set("Cross-Origin-Embedder-Policy", "require-corp");
  headers.set("Cross-Origin-Resource-Policy", "same-origin");
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
