import { BLACK, WHITE, newPosition, opponent, playMove } from "./rules.js";
import { KifuError, buildPositions, playersText, pointsText, readKifu } from "./kifu.js";
import { Engine } from "./engine.js";
import { gameRules } from "./engine-input.js";
import { loadSettings } from "./settings.js";
import { drawBoard, pointAt } from "./board.js";
import { analyze, canStart, checkSaved, closeReview, currentReview, drawPanel, keepReview, lessonAt, noteLand, openReview, refreshReview, setUpPanel, verdictAt } from "./panel.js";
import { countOf, countWish, drawScore, isCounting, setUpCount, switchCount } from "./count-panel.js";
import { finish, rest, serve, setUpDesk } from "./desk.js";
import { closeDiagram, diagramView, drawDiagramPanel, goToStep, openDiagram, setUpDiagram } from "./diagram.js";
import { askView, askWish, closeAsk, follow, isAsking, openAsk, placeStone, setUpAsk, takeBack } from "./ask.js";
import { clearGames, forgetPlace, gameId, lastPlace, loadAnalysis, rememberPlace, saveGame } from "./library.js";
import { refreshRecent, setUpRecent } from "./recent.js";
import { markIcon } from "./svg.js";

// ───────── 1. 기억하기 ─────────

const engine = new Engine();
const settings = loadSettings();

// 국면을 순서대로 쌓아 둔다. positions[0]은 처음 국면, positions[1]은 1수를 둔 뒤의 국면이다.
let positions = [newPosition()];
// 지금 보고 있는 국면이 몇 번째인지
let index = 0;
// 열어 둔 기보. null이면 직접 두어 보는 판이다.
let kifu = null;
// 바둑판 아래에 먼저 보여 줄 안내 { headline, detail }. 없으면 null. 무엇이든 다시 누르면 지운다
let notice = null;
// 바둑판에서 손가락으로 누르고 있는 자리. 없으면 null
let pressed = null;

// 기보 없이 직접 두어 볼 때의 규칙
const FREE_RULES = gameRules({ rules: null, komi: null, setup: [], firstColor: BLACK });

const firstColor = () => kifu?.firstColor ?? BLACK;
const rulesNow = () => currentReview()?.rules ?? FREE_RULES;
const colorName = (color) => (color === BLACK ? "흑" : "백");

// ───────── 2. 그리기 ─────────

const element = (id) => document.getElementById(id);
const boardSvg = element("board");
const fileInput = element("file");
const slider = element("slider");
const screen = document.querySelector("main");

// 지금 바둑판에 보이는 장면. 모양은 count-panel.js의 설명
//   asked  질문하기를 열었으면 그 화면(ask.js의 askView)
//   view   참고도나 질문하기의 답을 보고 있으면 그 그림(diagram.js의 diagramView)
function sceneOf(asked, view) {
  const position = (view ?? asked)?.position ?? positions[index];
  const { lastMove } = position;
  const number = kifu && !asked && !view ? index : null;
  const color = number !== null ? currentReview().colorAt(number) : lastMove ? opponent(lastMove.color) : firstColor();
  return { position, color, rules: rulesNow(), number };
}

const sceneNow = () => sceneOf(askView(), diagramView());

function draw() {
  refreshReview();
  const asked = askView();
  const view = diagramView();
  const mode = asked ? "ask" : view ? "study" : kifu ? "game" : "free";
  const scene = sceneOf(asked, view);
  const count = countOf(scene, currentReview());
  const verdict = kifu && !asked ? verdictAt(index) : null;

  drawBoard(boardSvg, scene.position, {
    grade: mode === "game" ? verdict?.grade : null,
    preview: pressed && { ...pressed, color: scene.color, allowed: playMove(scene.position, { ...pressed, color: scene.color }).ok },
    land: count?.marks,
    asked: asked && [...asked.stones, ...(view?.diagram.numbers ?? [])],
    diagram: view && { ...view.diagram, squares: count ? [] : view.diagram.squares }, // 계가하는 네모와 섞이지 않게
  });
  screen.dataset.mode = mode;
  screen.classList.toggle("studying", Boolean(view));
  element("close").hidden = !kifu;
  drawScore(count, scoreTexts(scene));
  drawMessage(notice ?? {
    ask: () => asked.message,
    study: () => ({ ...verdict, basis: "", detail: "" }), // 설명까지 한 화면에 들어오게 줄인다
    game: () => verdict ?? { headline: moveText(), detail: canStart() ? "분석하면 악수를 찾아요." : "" },
    free: () => ({ headline: index === 0 ? "기보를 열거나 직접 두어 보세요" : "직접 두어 보는 중" }),
  }[mode]());
  drawButton("left", {
    ask: { text: "돌아가기", act: leaveAsk },
    study: { text: "실전으로", act: leaveStudy },
    game: verdict?.studied ? { text: "참고도 보기", act: enterStudy, look: "solid" } : canStart() && { text: "분석 시작", act: analyze, look: "solid" },
    free: { text: "기보 열기", act: () => fileInput.click(), look: "solid" },
  }[mode]);
  drawButton("right", asked ? { ...asked.button, look: "ask solid" } : { text: "질문하기", act: enterAsk, look: "ask" });

  element("diagram").hidden = !view;
  element("undo-bar").hidden = Boolean(view) || !(asked ? asked.canUndo : mode === "free" && index > 0);
  element("game").hidden = mode !== "game";
  if (mode === "game") {
    drawWalk();
    drawPanel(index);
  }
  if (view) drawDiagramPanel();
  serve();
}

// 엔진은 1초에 여러 번 답하므로, 화면은 다음에 그릴 차례가 올 때 한 번만 다시 그린다.
let waiting = false;
function redraw() {
  if (waiting) return;
  waiting = true;
  requestAnimationFrame(() => {
    waiting = false;
    draw();
  });
}

const calm = matchMedia("(prefers-reduced-motion: reduce)"); // 화면이 움직이는 것을 줄여 달라고 기기에 설정해 두었는지

// 화면이 크게 바뀔 때, 앞 화면이 스르르 사라지며 새 화면이 나타나게 한다. 그럴 수 없는 브라우저에서는 바로 바꾼다.
//   act     무엇을 바꿀지
//   settle  새로 그린 다음에 할 일. 화면을 알맞은 곳으로 넘기는 데 쓴다
// 다 바꾸면 끝나는 약속(promise)을 돌려준다
async function change(act, settle = () => {}) {
  // 브라우저는 이 이름이 붙은 것을 사진으로 찍어 움직인다. 앞 화면만 찍고 새 화면은 찍지 않는다.
  // 그러면 사진이 사라지는 동안에도 새 화면을 바로 누를 수 있다.
  const setName = (name) => { document.documentElement.style.viewTransitionName = name; };
  const update = () => {
    act();
    draw();
    settle();
    setName("none");
  };
  if (!document.startViewTransition || calm.matches || document.hidden) return update();
  setName("root");
  const transition = document.startViewTransition(update);
  transition.ready.catch(() => {}); // 잇달아 바꾸면 앞의 것은 스르르 바뀌지 않고 건너뛴다
  await transition.updateCallbackDone;
}

// 바둑판 위의 띠에 적을 글. 기보의 처음 장면에는 덤과 규칙을, 마지막 장면에는 결과를 적는다.
function scoreTexts({ position: { captured }, color, number }) {
  const isLast = number !== null && number === positions.length - 1;
  const texts = number === 0 ? infoTexts() : [
    isLast ? "마지막 장면" : `${colorName(color)} 차례`,
    captured[BLACK] + captured[WHITE] > 0 && `따낸 돌 흑 ${captured[BLACK]} 백 ${captured[WHITE]}`,
    isLast && kifu.result,
  ];
  const reading = number > 0 ? currentReview().readings[number] : null;
  return { names: kifu && playersText(kifu), lead: reading ? reading.lead : null, detail: texts.filter(Boolean).join(" · ") };
}

// 기보의 결과와 덤, 규칙
function infoTexts() {
  const rules = { korean: "한국룰", japanese: "일본룰", chinese: "중국룰" };
  const blackSetup = kifu.setup.filter((stone) => stone.color === BLACK).length;
  return [
    kifu.result,
    blackSetup > 1 && kifu.firstColor === WHITE && `${blackSetup}점 접바둑`,
    kifu.komi === null ? "덤 정보 없음" : `덤 ${pointsText(kifu.komi)}`,
    rules[kifu.rules] ?? kifu.rules,
  ];
}

// 바둑판 아래의 글. 모양은 verdict.js의 describeVerdict와 ask.js의 askView에 있다.
let written = "";
function drawMessage({ grade = null, tone = null, figure = false, name = "", basis = "", headline = "", detail = "", ratio }) {
  const progress = element("message-progress");
  progress.hidden = ratio === undefined;
  progress.value = ratio ?? 0;
  const label = [name, basis].filter(Boolean).join(" · ");
  const now = JSON.stringify([grade, tone, figure, label, headline, detail]);
  if (now === written) return; // 그대로면 건드리지 않는다. 화면을 읽어 주는 기능이 같은 말을 되풀이하지 않게 하려는 것이다
  written = now;
  const message = element("message");
  message.dataset.tone = tone ?? "";
  message.classList.toggle("figure", figure);
  element("message-name").replaceChildren(...(grade ? [markIcon(grade)] : []), label);
  element("message-headline").textContent = headline;
  element("message-detail").textContent = detail;
}

// 바둑판 아래의 단추 둘. button은 { text, act: 누르면 할 일, look: 모양 }. act가 없으면 누를 수 없고, button이 없으면 감춘다
const acts = {};
function drawButton(id, button) {
  const box = element(id);
  acts[id] = button?.act;
  box.hidden = !button;
  if (!button) return;
  box.textContent = button.text;
  box.className = button.look ?? "";
  box.disabled = !button.act;
}

// 방금 둔 수. 한 수 쉬면 바둑판에는 아무것도 보이지 않으므로 그렇다고 적는다.
function moveText() {
  const { lastMove } = positions[index];
  if (!lastMove) return "처음 장면";
  return `${colorName(lastMove.color)} ${lastMove.pass ? "한 수 쉼" : `${index}수`}`;
}

function drawWalk() {
  const end = positions.length - 1;
  const strong = document.createElement("strong");
  strong.textContent = index; // 지금 보는 수를 굵게 적는다: "88 / 118수"
  element("place").replaceChildren(strong, ` / ${end}수`);
  slider.max = end;
  slider.value = index;
  element("first").disabled = element("previous").disabled = index === 0;
  element("next").disabled = element("last").disabled = index === end;
}

// 안내는 무엇이든 다시 누를 때까지만 보여 준다.
for (const type of ["pointerdown", "keydown"]) {
  document.addEventListener(type, () => { notice = null; }, { capture: true });
}

// ───────── 3. 두어 보기: 누르면 돌을 놓는다 ─────────

// 둘 수 없는 이유를 사람의 말로 바꾼 것
const REASONS = {
  occupied: "이미 돌이 있는 자리예요",
  suicide: "두어도 활로가 없는 자리예요",
  ko: "패라서 바로 따낼 수 없어요",
};

// 지금 바둑판을 누르고 있는 손가락의 번호. 없으면 null
let activePointer = null;

// 기보와 참고도에서는 두지 않는다
const canPlace = () => (isAsking() ? askView().canPlace : !kifu);

boardSvg.addEventListener("pointerdown", (event) => {
  if (!canPlace() || activePointer !== null || event.button !== 0) return;
  activePointer = event.pointerId;
  boardSvg.setPointerCapture(event.pointerId);
  const view = diagramView();
  if (view) goToStep(view.step); // 답을 보여 주던 중이면 멈춘다. 그 장면에 이어서 둔다
  pressed = pointAt(boardSvg, event);
  draw();
});

boardSvg.addEventListener("pointermove", (event) => {
  if (event.pointerId !== activePointer) return;
  pressed = pointAt(boardSvg, event);
  draw();
});

// 손을 떼는 순간 돌이 놓인다. 바둑판 밖에서 떼면 취소된다.
boardSvg.addEventListener("pointerup", (event) => {
  if (event.pointerId !== activePointer) return;
  activePointer = pressed = null;
  const point = pointAt(boardSvg, event);
  if (point) place(point);
  draw();
});

boardSvg.addEventListener("pointercancel", (event) => {
  if (event.pointerId !== activePointer) return;
  activePointer = pressed = null;
  draw();
});

function place(point) {
  const { position, color } = sceneNow();
  const result = isAsking() ? placeStone(point, diagramView()?.path) : playMove(position, { ...point, color });
  if (!result.ok) {
    notice = { headline: REASONS[result.reason], detail: result.reason === "ko" ? "다른 곳에 한 번 둔 뒤에 따낼 수 있어요." : "" };
  } else if (!isAsking()) {
    positions.push(result.position);
    index++;
  }
}

function undo() {
  if (isAsking()) takeBack();
  else {
    positions.pop();
    index--;
  }
  draw();
}

element("undo").addEventListener("click", undo);

// ───────── 4. 기보 열고 닫기 ─────────

// 보던 참고도와 질문하기, 계가를 모두 거둔다.
function putAway() {
  closeAsk();
  closeDiagram();
  switchCount(false);
  rest();
}

// 기보를 열어 number수부터 보여 준다. 전에 분석한 것이면 분석도 꺼내 온다.
// 열지 못하면 까닭을 알려 주고 보던 화면에 그대로 있는다.
// game: { name, bytes } 파일의 이름과 내용. 파일을 읽는 중이면 다 읽을 때까지 기다린다(promise)
async function openGame(game, number = 0) {
  try {
    const { name, bytes } = await game;
    const opened = { ...readKifu(bytes), id: await gameId(bytes) };
    const built = buildPositions(opened);
    // 먼저 보관하고 꺼낸다. 그래야 보고 있던 기보를 다시 열어도 방금까지 읽은 것이 나온다.
    keepReview();
    const analysis = await loadAnalysis(opened.id);

    await change(() => {
      putAway();
      kifu = opened;
      positions = built.positions;
      index = Math.min(number, positions.length - 1);
      notice = built.problem ? { headline: `${built.problem - 1}수까지만 열었어요`, detail: "그다음 수는 둘 수 없는 자리예요." } : null;
      const progress = openReview(kifu, positions, analysis);
      saveGame({ id: kifu.id, name, bytes, opened: Date.now(), progress });
      rememberPlace(kifu.id, index);
    }, () => scrollTo({ top: 0, behavior: "instant" }));
  } catch (error) {
    if (!(error instanceof KifuError)) console.error(error);
    notice = { headline: "기보를 열지 못했어요", detail: error instanceof KifuError ? error.message : "파일을 다시 확인해 주세요." };
    draw();
  }
}

const readFile = async (file) => ({ name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) });

fileInput.addEventListener("change", () => {
  const file = fileInput.files[0];
  fileInput.value = ""; // 같은 파일을 다시 골라도 열리게 한다
  if (file) openGame(readFile(file));
});

async function closeGame() {
  await change(() => {
    putAway();
    closeReview();
    forgetPlace();
    kifu = null;
    positions = [newPosition()];
    index = 0;
    notice = null;
  }, () => scrollTo({ top: 0, behavior: "instant" }));
  refreshRecent();
}

element("close").addEventListener("click", closeGame);

// 보관한 것을 모두 지운다. 보던 기보는 먼저 닫는다. 분석하던 중이면 멈추고, 지운 뒤에 다시 보관되지 않게 하려는 것이다.
// removeNetworks: 신경망을 지우는 함수. engine.js의 설명
async function clearLibrary(removeNetworks) {
  putAway();
  if (kifu) await closeGame();
  const done = await Promise.all([clearGames(), removeNetworks()]);
  await refreshRecent();
  notice = done.every(Boolean) ? { headline: "보관한 것을 모두 지웠어요" } : { headline: "다 지우지 못했어요", detail: "한 번 더 해 보세요." };
  draw();
}

// ───────── 5. 기보 넘기기 ─────────

function goTo(number) {
  index = Math.max(0, Math.min(positions.length - 1, number));
  rememberPlace(kifu.id, index);
  draw();
}

slider.addEventListener("input", () => goTo(Number(slider.value)));
element("first").addEventListener("click", () => goTo(0));
element("previous").addEventListener("click", () => goTo(index - 1));
element("next").addEventListener("click", () => goTo(index + 1));
element("last").addEventListener("click", () => goTo(positions.length - 1));

// ───────── 6. 화면을 알맞은 곳으로 넘기기 ─────────

const wide = matchMedia("(orientation: landscape) and (min-width: 700px)"); // 바둑판이 왼쪽에 늘 떠 있는 배치. style.css와 같게
const BAR = 52; // 화면 아래에 붙은 단추 줄의 높이

// 바둑판과 그 위아래의 글이 한눈에 보이지 않으면, 바둑판 위의 한 줄이 화면 맨 위에 오게 넘긴다.
function showBoard(behavior = "smooth") {
  if (wide.matches) return;
  const isShown = (id) => element(id).getClientRects().length > 0;
  const lowest = element(["lessons", "graph", "slider", "talk"].find(isShown)); // 그 아래의 목록은 보이지 않아도 된다
  const { top } = element("score").getBoundingClientRect();
  if (top >= 0 && lowest.getBoundingClientRect().bottom + BAR <= innerHeight) return;
  element("score").scrollIntoView({ behavior, block: "start" });
}

// 참고도와 질문하기를 열었을 때
function showStudy() {
  if (wide.matches) scrollTo({ top: 0, behavior: "instant" });
  else showBoard("instant");
}

// ───────── 7. 참고도와 질문하기를 열고 닫기 ─────────

const back = { study: 0, ask: null }; // 돌아갈 곳. 참고도를 열기 전에 화면을 넘겨 둔 만큼과, 질문하기를 열기 전에 보던 것

function enterStudy() {
  change(() => {
    back.study = scrollY;
    openDiagram(lessonAt(index));
  }, showStudy);
}

function leaveStudy() {
  change(closeDiagram, () => scrollTo({ top: back.study, behavior: "instant" }));
}

// 보던 장면에서 질문하기를 연다. 참고도를 보던 중이면 그 장면에 이어서 둔다.
function enterAsk() {
  change(() => {
    const view = diagramView();
    const played = positions.slice(0, index + 1);
    back.ask = { place: closeDiagram(), scrolled: scrollY };
    openAsk({ trail: view ? follow(played, view.path) : played, firstColor: firstColor(), rules: rulesNow() });
  }, showStudy);
}

function leaveAsk() {
  change(() => {
    closeAsk();
    if (back.ask.place) openDiagram(back.ask.place.lesson, back.ask.place); // 보던 그림의 보던 수로
    if (!isCounting()) finish();
  }, () => scrollTo({ top: back.ask.scrolled, behavior: "instant" }));
}

for (const id of ["left", "right"]) {
  element(id).addEventListener("click", (event) => {
    if (event.detail <= 1) acts[id]?.(); // 빠르게 두 번 눌러도 열리자마자 닫히지 않게 한다
  });
}

// ───────── 8. 계가 켜고 끄기 ─────────

// 켜 둔 채로 수를 넘기면 장면마다 다시 센다.
function toggleCount() {
  switchCount(!isCounting());
  if (!isCounting() && !isAsking()) finish();
  draw();
}

element("count-toggle").addEventListener("click", (event) => {
  if (event.detail <= 1) toggleCount(); // 빠르게 두 번 눌러도 켜지자마자 꺼지지 않게 한다
});

// ───────── 9. 엔진에게 부탁하기 ─────────

// 계가와 질문하기에 쓸 신경망. 분석한 기보면 분석에서 실제로 쓴 것을 쓴다. 그래야 집 수가 서로 맞는다.
function networkNow() {
  const review = currentReview();
  return review?.wanted === settings.network ? review.network : settings.network;
}

// 분석에서 이미 그만큼 깊이 읽은 국면이면 그 결과. 아니면 null
function known(position) {
  const review = currentReview();
  const reading = review?.readings[review.positions.indexOf(position)];
  return reading?.deep && review.visits >= settings.visits && review.network === networkNow() ? reading : null;
}

// 지금 읽어야 할 것. 묻고 기다리는 답부터 읽는다. 모양은 reader.js의 설명. 없으면 null
function nextWish() {
  const onRead = () => {
    checkSaved(); // 방금 신경망을 내려받았을 수 있다
    noteLand();
  };
  return askWish() ?? countWish(sceneNow(), currentReview(), { network: networkNow(), visits: settings.visits, onRead });
}

// ───────── 10. 키보드 ─────────

// PC에서는 방향키와 Home, End 키로도 넘긴다. 참고도에서는 참고도의 돌을 넘긴다.
// Esc는 돌아가기, Backspace는 무르기, 질문하기에서 Enter는 질문이다.
document.addEventListener("keydown", (event) => {
  if (event.altKey || event.ctrlKey || event.metaKey) return;
  if (event.target.closest("input, select, dialog")) return; // 슬라이더와 설정 창은 방향키를 스스로 쓴다
  const view = diagramView();
  if (event.key === "Escape") {
    if (isAsking()) leaveAsk();
    else if (view) leaveStudy();
    else if (isCounting()) toggleCount();
    return;
  }
  if (event.key === "Backspace" && (isAsking() ? askView().canUndo : !kifu && index > 0)) return undo();
  if (event.key === "Enter" && isAsking() && !event.target.closest("button")) return void acts.right?.();
  if (!view && (isAsking() || !kifu)) return;
  const [now, end, go] = view ? [view.step, view.last, goToStep] : [index, positions.length - 1, goTo];
  const places = { ArrowLeft: now - 1, ArrowRight: now + 1, Home: 0, End: end };
  if (!(event.key in places)) return;
  event.preventDefault();
  go(places[event.key]);
});

// ───────── 11. 시작하기 ─────────

setUpDesk({ engine, nextWish, review: currentReview, redraw });
setUpDiagram({ redraw: draw, change });
setUpAsk({ settings, network: networkNow, known, redraw, change: (act) => change(act, showStudy) });
setUpCount();
setUpPanel({ engine, settings, nextWish, goTo, redraw, showBoard, clearLibrary });
setUpRecent({ openGame });
draw();

// 기보를 닫지 않고 나갔으면 보던 자리를 다시 보여 준다.
refreshRecent().then((games) => {
  const place = lastPlace();
  const game = games.find(({ id }) => id === place?.id);
  if (game && !kifu) openGame(game, place.index);
});
