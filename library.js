// 열었던 기보와 그 분석을 이 기기에 보관한다. 브라우저 안의 작은 데이터베이스(IndexedDB)를 쓴다.
// 인터넷으로 보내지 않으므로 다른 기기에서는 보이지 않고, 브라우저의 데이터를 지우면 함께 사라진다.
//
// 기보 하나가 두 칸에 나뉘어 들어간다. 목록을 보여 줄 때 큰 분석까지 꺼내지 않기 위해서다.
//   games     id        파일의 내용으로 만든 이름. gameId의 설명
//             name      파일 이름
//             bytes     파일의 내용. 대국자나 결과는 보여 줄 때마다 여기서 읽는다
//             opened    마지막으로 연 때. Date.now()의 값
//             progress  분석을 어디까지 했는지. review.js의 progress
//   analyses  id, analysis(review.js의 save가 꺼낸 것)
//
// 보관하지 못해도 앱은 그대로 쓸 수 있어야 한다. 그래서 문제가 생기면 오류를 던지지 않고 빈손으로 돌아온다.

const NAME = "bija-games";
const PLACE = "bija-place";
const STORES = ["games", "analyses"];

const LIMIT = 100;     // 이보다 많아지면 연 지 오래된 것부터 지운다
const PATIENCE = 3000; // 보관함이 3초 안에 답하지 않으면 못 쓰는 것으로 본다

// ───────── 보관함 열기 ─────────

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(NAME, 1);
    // 이 기기에서 처음 열 때 한 번만 불린다
    request.onupgradeneeded = () => {
      for (const store of STORES) request.result.createObjectStore(store, { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

// 보관함을 열어 일을 하나 하고 닫는다. 다른 앱에 다녀오면 아이폰이 열어 둔 보관함을 끊기도 해서 매번 새로 연다.
// work가 꺼내 달라는 부탁(request)을 돌려주면 꺼낸 것을, 아니면 true를 돌려준다.
async function use(mode, work) {
  const database = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction(STORES, mode);
      const request = work(transaction.objectStore("games"), transaction.objectStore("analyses"));
      transaction.oncomplete = () => resolve(request ? request.result : true);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    database.close();
  }
}

let line = Promise.resolve(); // 부탁받은 일들의 줄

// 부탁받은 차례대로 하나씩 한다. 그래서 넣자마자 꺼내도 방금 넣은 것이 나온다.
// otherwise: 하지 못했거나 찾는 것이 없을 때 대신 돌려줄 것
function ask(mode, work, otherwise) {
  line = line.then(async () => {
    const tooLate = new Promise((_, reject) => setTimeout(reject, PATIENCE, new Error("보관함이 답하지 않아요")));
    try {
      return await Promise.race([use(mode, work), tooLate]) ?? otherwise;
    } catch (error) {
      console.warn(error);
      return otherwise;
    }
  });
  return line;
}

// ───────── 기보 ─────────

// 파일의 내용으로 이름을 만든다. 내용이 같으면 늘 같고, 한 글자만 달라도 완전히 다르다. 사람의 지문과 같다.
export async function gameId(bytes) {
  if (!globalThis.crypto?.subtle) return null; // https가 아닌 주소에서는 만들 수 없다. 그러면 보관하지 않는다
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

const latestFirst = (a, b) => b.opened - a.opened;

export async function listGames() {
  return (await ask("readonly", (games) => games.getAll(), [])).sort(latestFirst);
}

export function saveGame(game) {
  return ask("readwrite", (games, analyses) => {
    games.put(game);
    games.getAll().onsuccess = ({ target }) => {
      for (const { id } of target.result.sort(latestFirst).slice(LIMIT)) {
        games.delete(id);
        analyses.delete(id);
      }
    };
  }, false);
}

export function removeGame(id) {
  return ask("readwrite", (games, analyses) => {
    games.delete(id);
    analyses.delete(id);
  }, false);
}

// 기보와 분석을 모두 지운다. 지웠으면 true
export function clearGames() {
  return ask("readwrite", (games, analyses) => {
    games.clear();
    analyses.clear();
  }, false);
}

// ───────── 분석 ─────────

export async function loadAnalysis(id) {
  return (await ask("readonly", (_, analyses) => analyses.get(id), null))?.analysis ?? null;
}

// 보관했으면 true, 하지 못했으면 false
export function saveAnalysis(id, analysis, progress) {
  askToKeep();
  return ask("readwrite", (games, analyses) => {
    games.get(id).onsuccess = ({ target }) => {
      // 목록에 없는 기보의 분석은 나중에 찾을 수 없으므로 넣지 않는다
      if (!target.result) return target.transaction.abort();
      games.put({ ...target.result, progress });
      analyses.put({ id, analysis });
    };
  }, false);
}

// 저장 공간이 모자라도 지우지 말아 달라고 브라우저에 한 번 부탁해 둔다. 들어줄지는 브라우저가 정한다.
let asked = false;
function askToKeep() {
  if (!asked) navigator.storage?.persist?.().catch(() => {});
  asked = true;
}

// ───────── 보던 자리 ─────────

// 보고 있는 기보와 수를 적어 둔다. 기보를 닫지 않고 나갔다 오면 거기부터 다시 보여 준다.
export function rememberPlace(id, index) {
  try {
    localStorage.setItem(PLACE, JSON.stringify({ id, index }));
  } catch {
    // 적어 두지 못하면 다음에는 시작 화면부터 보여 준다
  }
}

export function forgetPlace() {
  try {
    localStorage.removeItem(PLACE);
  } catch {
    // 저장소를 쓸 수 없으면 적어 둔 것도 없다
  }
}

// { id, index } 또는 null
export function lastPlace() {
  try {
    return JSON.parse(localStorage.getItem(PLACE));
  } catch {
    return null;
  }
}
