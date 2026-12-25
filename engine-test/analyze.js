import { KataGoEngineClient } from "./engine/client.js";
import { turnOnIsolation } from "./isolation.js";
import { showReport } from "./report.js";

const MODEL = new URL("engine/models/g170e-b10c128-s1141046784-d204142634.bin.gz", import.meta.url).href;
const VISITS = 200;           // 수읽기 횟수
const TIME_LIMIT = 60000;     // 분석은 길어도 60초까지만
const KOMI = 6.5;
const SIZE = 19;

// 시험 국면: 화점 네 곳에 둔 뒤 흑이 왼쪽 아래 삼삼에 들어왔다.
// 백은 C4나 D3으로 막는 것이 정석이라 엔진의 답을 확인하기 쉽다.
const MOVES = [
  { player: "black", x: 15, y: 3 },
  { player: "white", x: 3, y: 15 },
  { player: "black", x: 15, y: 15 },
  { player: "white", x: 3, y: 3 },
  { player: "black", x: 2, y: 16 },
];

const boardSvg = document.getElementById("board");
const message = document.getElementById("verdict");
const list = document.getElementById("results");
const buttons = [document.getElementById("gpu"), document.getElementById("cpu")];

// ───────── 바둑판 ─────────

// 앞에서부터 count수까지 둔 바둑판. 엔진이 최근 몇 수의 모양도 함께 본다.
function boardAfter(count) {
  const board = Array.from({ length: SIZE }, () => new Array(SIZE).fill(null));
  for (const move of MOVES.slice(0, count)) board[move.y][move.x] = move.player;
  return board;
}

// 가로는 I를 빼고 A~T, 세로는 아래부터 1~19로 부른다. 예: C4
function pointName({ x, y }) {
  return x < 0 ? "패스" : "ABCDEFGHJKLMNOPQRST"[x] + (SIZE - y);
}

function drawBoard(suggestions = []) {
  const at = (index) => 13 + index * 20;
  const parts = [];
  for (let i = 0; i < SIZE; i++) {
    parts.push(`<line class="line" x1="13" x2="373" y1="${at(i)}" y2="${at(i)}"/>`);
    parts.push(`<line class="line" y1="13" y2="373" x1="${at(i)}" x2="${at(i)}"/>`);
  }
  for (const y of [3, 9, 15]) {
    for (const x of [3, 9, 15]) parts.push(`<circle class="star" cx="${at(x)}" cy="${at(y)}" r="2.2"/>`);
  }
  for (const { x, y, player } of MOVES) {
    parts.push(`<circle class="${player}" cx="${at(x)}" cy="${at(y)}" r="9.6"/>`);
  }
  suggestions.filter((move) => move.x >= 0).forEach((move, i) => {
    parts.push(`<circle class="suggest" cx="${at(move.x)}" cy="${at(move.y)}" r="9.6"/>`);
    parts.push(`<text class="suggest-number" x="${at(move.x)}" y="${at(move.y)}">${i + 1}</text>`);
  });
  boardSvg.setAttribute("viewBox", "0 0 386 386");
  boardSvg.innerHTML = parts.join("");
}

// ───────── 결과를 말로 바꾸기 ─────────

const seconds = (ms) => (ms / 1000).toFixed(1) + "초";
const percent = (rate) => (rate * 100).toFixed(1) + "%";

// 엔진은 항상 흑을 기준으로 집 차이를 알려 준다. 음수면 백이 앞선 것이다.
function leadText(lead) {
  if (Math.abs(lead) < 0.05) return "팽팽함";
  return `${lead > 0 ? "흑" : "백"} ${Math.abs(lead).toFixed(1)}집 앞섬`;
}

function addResult(mark, title, detail) {
  const item = document.createElement("li");
  const cells = ["span", "strong", "small"].map((tag) => document.createElement(tag));
  [mark, title, detail].forEach((text, i) => { cells[i].textContent = text; });
  item.append(...cells);
  list.append(item);
}

// ───────── 분석 ─────────

const STAGES = {
  fetch: "신경망을 내려받는 중…",
  parse: "신경망을 읽는 중…",
  warmup: "계산 준비 중…",
  probe: "이 기기에 맞는 속도를 찾는 중…",
};

async function run(backend) {
  buttons.forEach((button) => { button.disabled = true; });
  list.replaceChildren();
  drawBoard();
  const client = new KataGoEngineClient();
  client.onLoadProgress(({ stage }) => { message.textContent = STAGES[stage] ?? "준비 중…"; });

  try {
    const loadStart = performance.now();
    await client.init(MODEL, backend);
    const loadTime = performance.now() - loadStart;

    message.textContent = "수읽기 중…";
    const count = MOVES.length;
    const start = performance.now();
    const result = await client.analyze({
      modelUrl: MODEL,
      backend,
      board: boardAfter(count),
      previousBoard: boardAfter(count - 1),
      previousPreviousBoard: boardAfter(count - 2),
      previousPreviousPreviousBoard: boardAfter(count - 3),
      currentPlayer: "white",
      moveHistory: MOVES,
      komi: KOMI,
      rules: "korean",
      visits: VISITS,
      maxTimeMs: TIME_LIMIT,
      topK: 5,
      analysisPvLen: 8,
      ownershipMode: "none",
      reportDuringSearchEveryMs: 500,
      onProgress: ({ rootVisits }) => { message.textContent = `수읽기 중… ${rootVisits} / ${VISITS}`; },
    });
    const time = performance.now() - start;
    showResult({ backend, used: client.getEngineInfo().backend, loadTime, time, result });
  } catch (error) {
    const reason = error?.message ?? String(error);
    message.textContent = "분석하지 못했어요: " + reason;
    showReport(["bija 엔진 시험 2", `요청: ${backend}`, "실패: " + reason, "브라우저: " + navigator.userAgent].join("\n"));
  } finally {
    client.dispose();
    buttons.forEach((button) => { button.disabled = false; });
  }
}

function showResult({ backend, used, loadTime, time, result }) {
  const names = {
    webgpu: "그래픽 칩(WebGPU)",
    webgl: "그래픽 칩(WebGL, 예전 방식)",
    wasm: "CPU(WASM)",
    cpu: "CPU(느린 방식)",
  };
  const best = result.moves.slice(0, 3);
  const speed = result.rootVisits / (time / 1000);
  const switched = used !== backend ? " 요청한 방식이 안 되어 자동으로 바뀌었어요." : "";

  drawBoard(best);
  message.textContent = `엔진이 작동했어요. 추천 1번은 ${pointName(best[0])}입니다.`;

  addResult("⚙️", names[used] ?? used, `준비 ${seconds(loadTime)} · 분석 ${seconds(time)}.${switched}`);
  addResult("⏱️", `1초에 수읽기 ${speed.toFixed(0)}번`, `${result.rootVisits}번 읽음`);
  addResult("⚖️", leadText(result.rootScoreLead), `흑 승률 ${percent(result.rootWinRate)}`);
  best.forEach((move, i) => {
    addResult(`${i + 1}번`, pointName(move), `${leadText(move.scoreLead)} · 흑 승률 ${percent(move.winRate)} · ${move.visits}번 읽음 · 예상 수순 ${move.pv.join(" ")}`);
  });

  showReport([
    "bija 엔진 시험 2",
    `방식: ${used}${switched ? ` (요청 ${backend})` : ""}`,
    `준비 ${seconds(loadTime)}, 분석 ${seconds(time)}, ${result.rootVisits}번, 초당 ${speed.toFixed(1)}번`,
    `형세: ${leadText(result.rootScoreLead)}, 흑 승률 ${percent(result.rootWinRate)}`,
    ...best.map((move, i) => `${i + 1}. ${pointName(move)} ${leadText(move.scoreLead)} ${move.visits}번`),
    "브라우저: " + navigator.userAgent,
  ].join("\n"));
}

drawBoard();
await turnOnIsolation(); // CPU 여러 개를 함께 쓰는 데 필요하다
buttons[0].addEventListener("click", () => run("webgpu"));
buttons[1].addEventListener("click", () => run("wasm"));
