// 분석 화면. 분석을 시작하고 멈추고, 찾은 수들을 그래프와 목록으로 보여 준다.

import { BLACK, WHITE } from "./rules.js";
import { pointsText } from "./kifu.js";
import { GRADES, isBad, rateChange } from "./judge.js";
import { isDownloaded, removeNetworks } from "./engine.js";
import { Review } from "./review.js";
import { Graph } from "./graph.js";
import { keepAwake } from "./awake.js";
import { rest } from "./desk.js";
import { saveAnalysis } from "./library.js";
import { setUpSettings } from "./settings-dialog.js";
import { markIcon } from "./svg.js";
import { canStudy } from "./variation.js";
import { makeLesson } from "./lesson.js";
import { describeDownload, describeProblem, fillNotice, megabytes } from "./notice.js";
import { describeVerdict, shortScore } from "./verdict.js";

const element = (id) => document.getElementById(id);

// ───────── 1. 기억하기 ─────────

let review = null;       // 열어 둔 기보의 분석. 기보가 없으면 null
let judged = new Map();  // 수의 번호 → 판정
let index = 0;           // 지금 보고 있는 국면
let problem = null;      // 분석을 못 하게 된 까닭. notice.js의 describeProblem
let saved = null;        // 고른 신경망이 이 기기에 있는지. 아직 모르면 null

// 분석을 이 기기에 보관하는 일
const KEEP_EVERY = 10000; // 분석하는 동안에는 10초마다 보관한다. 페이지가 갑자기 닫혀도 거의 잃지 않는다
let changed = false;     // 보관한 뒤에 더 읽었으면 true
let keptAt = 0;          // 마지막으로 보관한 때
let kept = null;         // 보관되어 있으면 true, 하지 못했으면 false, 아직이면 null

// 목록과 그래프에 보여 줄 것
let side = null;         // BLACK, WHITE 또는 null(둘 다)
const shown = { blunder: true, mistake: true, slip: false, good: true };

// app.js가 알려 주는 것들
let engine;
let settings;
let nextWish;            // 분석하다가도 먼저 읽어 줄 것을 알려 주는 함수. review.js의 설명
let goTo;                // 다른 수로 옮긴다
let redraw;              // 다음에 화면을 그릴 차례가 오면 모두 다시 그린다. 그 안에서 drawPanel도 불린다
let showBoard;           // 바둑판이 보이게 화면을 넘긴다
let clearLibrary;        // 보던 기보를 닫고, 보관한 기보와 분석을 모두 지운다

export const currentReview = () => review;

// ───────── 2. app.js가 부르는 것들 ─────────

// 기보의 분석을 화면에 연다. analysis는 보관해 두었던 분석. 없으면 null
// 분석을 어디까지 했는지 돌려준다. review.js의 progress
export function openReview(kifu, positions, analysis) {
  closeReview();
  review = new Review(kifu, positions);
  review.nextWish = nextWish;
  kept = review.restore(analysis) || null;
  checkSaved();
  return review.progress(settings.limits);
}

export function closeReview() {
  review?.stop();
  keepReview();
  review = null;
  problem = null;
  keepAwake(false);
}

// 읽은 것으로 수들을 다시 판정한다. 화면을 그리기 전에 부른다.
export function refreshReview() {
  judged = new Map(review?.judge(settings.limits).map((item) => [item.number, item]));
}

// 방금 둔 수(number번째)를 평가한 말. 모양은 verdict.js의 describeVerdict. 분석하기 전이면 null
// studied는 참고도를 보여 줄 수 있으면 true
export function verdictAt(number) {
  if (!review?.started) return null;
  if (number === 0) {
    if (!review.isFinished(settings.limits)) return { headline: "처음 장면", detail: "‘>’를 누르면 한 수씩 넘어가요." };
    const hasBad = [...judged.values()].some(({ grade }) => grade === "blunder" || grade === "mistake");
    return { headline: "분석이 끝났어요", detail: hasBad ? "‘다음 악수’를 눌러 보세요." : "악수가 없는 판이에요!" };
  }
  const item = judged.get(number);
  if (!item) return { headline: `${number}수`, detail: "아직 읽지 않은 수예요." };
  return { ...describeVerdict(item, number), studied: Boolean(item.grade) && canStudy(review.readings[number - 1], review.readings[number]) };
}

// number번째 수의 참고도와 설명. diagram.js가 보여 준다. 모양은 lesson.js의 설명
export function lessonAt(number) {
  return makeLesson({
    ...review.sceneOf(judged.get(number)),
    next: judged.get(number + 1) ?? null,
    missed: settings.limits.slip,
    waiting: review.toStudy(settings.limits).includes(number),
  });
}

// 계가하느라 기보의 땅을 새로 읽었다. 분석한 기보면 그것도 함께 보관한다.
export function noteLand() {
  if (review?.started) changed = true;
  if (Date.now() - keptAt >= KEEP_EVERY) keepReview();
}

// ───────── 3. 분석하기 ─────────

// 아직 분석하지 않은 기보인지
export const canStart = () => Boolean(review && !review.started && !review.running && !problem);

export async function analyze() {
  const mine = review;
  if (problem?.startOver) mine.reset();
  problem = null;
  rest(); // 계가하느라 켜 둔 엔진이 있으면 끈다
  keepAwake(true);
  keptAt = Date.now();
  try {
    await mine.run(engine, settings, () => {
      if (review !== mine) return;
      changed = true;
      if (Date.now() - keptAt >= KEEP_EVERY) keepReview();
      redraw();
    });
  } catch (error) {
    console.error(error);
    if (review === mine) problem = describeProblem(error);
  } finally {
    if (review === mine && !mine.running) {
      keepReview();
      keepAwake(false);
      checkSaved();
      redraw();
    }
  }
}

// 지금까지 읽은 것을 이 기기에 보관한다. 새로 읽은 것이 없으면 아무 일도 하지 않는다.
export async function keepReview() {
  const mine = review;
  const analysis = changed ? mine?.save() : null;
  changed = false;
  if (!analysis) return;
  keptAt = Date.now();
  const done = await saveAnalysis(mine.id, analysis, mine.progress(settings.limits));
  if (review !== mine) return;
  kept = done;
  if (!done) changed = true; // 다음 기회에 다시 해 본다
  redraw();
}

// 고른 신경망이 이 기기에 있는지 알아본다. 처음 분석할 때 얼마를 내려받는지 알려 주려는 것이다.
export async function checkSaved() {
  const { network } = settings;
  const result = await isDownloaded(network);
  if (network !== settings.network) return;
  saved = result;
  redraw();
}

// ───────── 4. 그리기 ─────────

const list = element("moves");
const graph = new Graph(element("graph"), (number) => goTo(number));
const sideButtons = [[null, element("side-both")], [BLACK, element("side-black")], [WHITE, element("side-white")]];
const gradeButtons = Object.keys(GRADES).map((grade) => [grade, element(`grade-${grade}`)]);

// 기보를 열어 두었을 때만 부른다. number는 지금 보고 있는 국면
export function drawPanel(number) {
  index = number;
  const { started } = review;
  const set = (hidden, ...ids) => ids.forEach((id) => element(id).toggleAttribute("hidden", hidden));
  set(started, "slider", "first", "last");
  set(!started, "graph", "previous-bad", "next-bad", "found");
  drawReport();
  if (!started) return;

  const mine = [...judged.values()].filter((item) => item.grade && (side === null || item.move.color === side));
  const marks = mine.filter((item) => shown[item.grade]);
  graph.draw({ readings: review.readings, marks, index });
  drawFilters(mine);
  drawList(marks);
  drawJump(marks);
}

// 분석이 어디까지 왔는지와 다음에 할 수 있는 일. 다 끝났으면 자리를 비우고 목록 아래에 요약만 남긴다.
function drawReport() {
  const report = describeReport();
  element("report").hidden = !report;
  element("summary").hidden = Boolean(report);
  if (!report) {
    element("summary").textContent = summaryText();
    return;
  }
  fillNotice(element("report"), report);
  element("analyze").classList.toggle("solid", !review.running);
}

function describeReport() {
  const total = review.moves.length;
  const now = Math.max(0, total - review.unread + 1); // 훑고 있는 수. 그 앞까지는 다 읽었다
  const checks = review.toCheck(settings.limits).length;
  const studies = review.toStudy(settings.limits).length;

  if (review.running) {
    const button = "멈추기";
    const detail = [leftText(review.secondsLeft(settings.limits)), "끝날 때까지 이 화면을 켜 두세요."].filter(Boolean).join(" · ");
    if (review.phase === "download") return { ...describeDownload(review.downloaded), button };
    if (review.phase === "scan") return { title: `수를 훑는 중 · ${now} / ${total}`, detail, ratio: now / total, button };
    if (review.phase === "check") {
      const checked = review.readings.filter((reading) => reading.deep).length;
      return { title: `다시 확인하는 중 · ${checks}곳 남음`, detail, ratio: checked / (checked + checks), button };
    }
    if (review.phase === "study") {
      const studied = review.owners.size;
      return { title: `참고도를 준비하는 중 · ${studies}개 남음`, detail, ratio: studied / (studied + studies), button };
    }
    return { title: "엔진을 준비하는 중", button };
  }
  if (problem) return problem;
  if (!review.started) return { title: "", detail: beforeText() }; // 시작하는 단추는 질문하기 옆에 있다
  if (review.isOutdated(settings)) {
    const isOther = review.wanted !== settings.network;
    return {
      title: isOther ? "다른 신경망으로 읽은 분석이에요" : `한 장면을 ${review.visits}번까지 읽은 분석이에요`,
      detail: `지금 고른 ${isOther ? "신경망으로" : `${settings.visits}번으로`} 처음부터 다시 읽을 수 있어요.`,
      button: "다시 분석",
    };
  }
  if (review.unread > 0) return { title: `${now - 1} / ${total}수까지 읽었어요`, button: "이어서 분석" };
  if (checks > 0) return { title: `${checks}곳을 더 확인할 수 있어요`, button: "이어서 분석" };
  if (studies > 0) return { title: `참고도 ${studies}개를 더 준비할 수 있어요`, button: "이어서 분석" };
  return null;
}

function beforeText() {
  const { rules } = review;
  return [
    rules.guessed && `기보에 덤 정보가 없어서 ${pointsText(rules.komi)}으로 계산해요.`,
    saved === false && `처음 한 번은 신경망 파일(${megabytes(settings.network)})을 내려받아요. 와이파이에서 시작하는 게 좋아요.`,
  ].filter(Boolean).join(" ");
}

function summaryText() {
  const fallback = review.network !== review.wanted && "이 기기에서는 정확한 신경망을 쓸 수 없어 작은 신경망으로 읽었어요.";
  const name = review.network === "strong" ? "정확한 신경망" : "빠른 신경망";
  const chip = review.backend === "webgpu" ? "그래픽 칩" : "CPU";
  const time = timeText(review.elapsed / 1000);
  return [
    `${time} 동안 한 장면을 ${review.visits}번까지 읽으며 분석했어요. (${name}, ${chip}, 1초에 ${Math.round(review.speed)}번)`,
    fallback,
    kept === true && "분석은 이 기기에 보관해 두었어요.",
    kept === false && "분석을 이 기기에 보관하지 못해서, 페이지를 닫으면 사라져요.",
    "‘약’은 빠르게 읽고 어림한 집 수예요.",
  ].filter(Boolean).join(" ");
}

function timeText(seconds) {
  const whole = Math.round(seconds);
  return whole < 60 ? `${whole}초` : `${Math.floor(whole / 60)}분 ${whole % 60}초`;
}

function leftText(seconds) {
  if (seconds === null) return "";
  return seconds < 60 ? "1분 안에 끝나요" : `약 ${Math.round(seconds / 60)}분 남음`;
}

function drawFilters(mine) {
  for (const [color, button] of sideButtons) button.setAttribute("aria-pressed", side === color);
  for (const [grade, button] of gradeButtons) {
    button.setAttribute("aria-pressed", shown[grade]);
    button.querySelector("strong").textContent = mine.filter((item) => item.grade === grade).length;
  }
}

function drawJump(marks) {
  const bad = marks.filter((item) => isBad(item.grade)).map((item) => item.number);
  const set = (id, number) => {
    element(id).disabled = number === undefined;
    element(id).dataset.number = number ?? "";
  };
  set("previous-bad", bad.findLast((number) => number < index));
  set("next-bad", bad.find((number) => number > index));
}

const rows = new Map(); // 수의 번호 → 목록의 한 줄

function drawList(marks) {
  const wanted = marks.map((item) => {
    const row = rows.get(item.number) ?? makeRow(item.number);
    fillRow(row, item);
    return row;
  });
  // 누르고 있는 줄이 사라지지 않게, 달라진 줄만 넣고 뺀다
  for (const row of [...list.children]) if (!wanted.includes(row)) row.remove();
  wanted.forEach((row, i) => { if (list.children[i] !== row) list.insertBefore(row, list.children[i] ?? null); });
  element("nothing").hidden = marks.length > 0;
  element("nothing").textContent = review.running ? "아직 찾은 수가 없어요." : "여기에 맞는 수가 없어요. 위에서 다른 종류도 켜 보세요.";
}

function makeRow(number) {
  const row = document.createElement("li");
  row.append(document.createElement("button"));
  row.firstChild.type = "button";
  row.firstChild.dataset.number = number;
  rows.set(number, row);
  return row;
}

function fillRow(row, item) {
  const button = row.firstChild;
  if (item.number === index) button.setAttribute("aria-current", "true");
  else button.removeAttribute("aria-current");

  const texts = [`${item.number}수`, item.move.color === BLACK ? "흑" : "백", GRADES[item.grade], shortScore(item), rateChange(item)];
  if (button.dataset.texts === texts.join()) return; // 그대로면 건드리지 않는다
  button.dataset.texts = texts.join();
  button.dataset.tone = isBad(item.grade) ? "bad" : "good";
  button.replaceChildren(markIcon(item.grade), ...texts.map((text) => {
    const span = document.createElement("span");
    span.textContent = text;
    return span;
  }));
}

// ───────── 5. 누르기 ─────────

function jumpTo(event) {
  const button = event.target.closest("button");
  if (!button) return;
  goTo(Number(button.dataset.number));
  showBoard();
}

export function setUpPanel(callbacks) {
  ({ engine, settings, nextWish, goTo, redraw, showBoard, clearLibrary } = callbacks);

  // 다른 앱으로 나가면 브라우저가 이 페이지를 닫아 버리기도 하므로, 나갈 때도 보관한다
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) keepReview();
  });

  const openSettings = setUpSettings(settings, checkSaved, () => clearLibrary(removeNetworks));
  element("open-settings").addEventListener("click", openSettings);
  element("analyze").addEventListener("click", () => {
    if (!review.running) return void analyze();
    review.stop();
    keepAwake(false);
    redraw();
  });

  for (const [color, button] of sideButtons) {
    button.addEventListener("click", () => {
      side = color;
      redraw();
    });
  }
  for (const [grade, button] of gradeButtons) {
    button.querySelector("strong").after(markIcon(grade));
    button.addEventListener("click", () => {
      shown[grade] = !shown[grade];
      redraw();
    });
  }
  list.addEventListener("click", jumpTo);
  element("previous-bad").addEventListener("click", jumpTo);
  element("next-bad").addEventListener("click", jumpTo);
}
