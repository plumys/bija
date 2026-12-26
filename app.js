import { BLACK, WHITE, newPosition, opponent, playMove } from "./rules.js";
import { KifuError, buildPositions, playersText, pointsText, readKifu } from "./kifu.js";
import { drawBoard, pointAt } from "./board.js";
import { closeReview, drawPanel, keepReview, lessonAt, openReview, setUpPanel, situationAt, territoryAt, verdictAt } from "./panel.js";
import { isCounting, switchCount } from "./count-panel.js";
import { closeDiagram, diagramView, drawDiagramPanel, goToStep, openDiagram, setUpDiagram } from "./diagram.js";
import { clearGames, forgetPlace, gameId, lastPlace, loadAnalysis, rememberPlace, saveGame } from "./library.js";
import { refreshRecent, setUpRecent } from "./recent.js";
import { markIcon, stoneIcon } from "./svg.js";

// ───────── 1. 기억하기: 국면을 순서대로 쌓아 둔다 ─────────

// positions[0]은 처음 국면, positions[1]은 1수를 둔 뒤의 국면이다.
let positions = [newPosition()];
// 지금 보고 있는 국면이 몇 번째인지
let index = 0;
// 열어 둔 기보. null이면 직접 두어 보는 판이다.
let kifu = null;
// 바둑판 아래에 먼저 보여 줄 안내. 다른 수로 옮겨 가면 지운다
let notice = "";

function current() {
  return positions[index];
}

function nextColor() {
  const { lastMove } = current();
  if (lastMove) return opponent(lastMove.color);
  return kifu ? kifu.firstColor : BLACK;
}

// 둘 수 없는 이유를 사람의 말로 바꾼 것
const REASONS = {
  occupied: "이미 돌이 있는 자리예요.",
  suicide: "착수 금지: 두어도 활로가 없는 자리예요.",
  ko: "패: 다른 곳에 한 번 둔 뒤에 따낼 수 있어요.",
};

// ───────── 2. 그리기 ─────────

const element = (id) => document.getElementById(id);
const boardSvg = element("board");
const fileInput = element("file");
const slider = element("slider");
const toggle = element("diagram-toggle");
const screen = document.querySelector("main");
const colorName = (color) => (color === BLACK ? "흑" : "백");

// point: 손가락으로 누르고 있는 자리. 없으면 null
function draw(point = null) {
  const verdict = kifu && verdictAt(index);
  const view = diagramView(); // 참고도를 보고 있지 않으면 null
  const color = nextColor();
  const preview = point && { ...point, color, allowed: playMove(current(), { ...point, color }).ok };
  if (view) drawBoard(boardSvg, view.position, { diagram: view.diagram });
  else drawBoard(boardSvg, current(), { grade: verdict?.grade, preview, land: territoryAt(index)?.marks });
  screen.classList.toggle("reading", Boolean(kifu));
  screen.classList.toggle("studying", Boolean(view));
  screen.classList.toggle("counting", isCounting());
  drawMessage(verdict);
  toggle.hidden = !view && !verdict?.studied;
  toggle.textContent = view ? "실전으로" : "참고도 보기";
  toggle.classList.toggle("primary", !view);
  drawText();
  drawPanel(index);
  drawDiagramPanel();
}

// 바둑판 아래의 글. 판정은 누구의 어떤 수인지, 몇 집 손해인지, 승률이 어떻게 바뀌었는지를 한 줄씩 적는다.
function drawMessage(verdict) {
  const said = notice || (kifu ? "" : guideText());
  const make = (tag, ...parts) => {
    const part = document.createElement(tag);
    part.append(...parts);
    return [part, " "];
  };
  const message = element("message");
  message.className = said || !verdict?.grade ? "" : verdict.grade === "good" ? "good" : "bad";
  if (said) message.replaceChildren(said);
  else if (verdict) {
    const { grade, name, headline, detail } = verdict;
    message.replaceChildren(
      ...(name ? make("span", ...(grade ? [markIcon(grade)] : []), name) : []),
      ...make("strong", headline),
      ...make("small", detail),
    );
  } else message.replaceChildren();
  document.querySelector(".verdict").hidden = !said && !verdict; // 분석하기 전에는 적을 것이 없다
}

// 기보 없이 직접 두어 볼 때의 안내
function guideText() {
  return index === 0 ? "기보를 열거나 직접 두어 보세요." : `${colorName(nextColor())} 차례예요.`;
}

// 방금 둔 수. 한 수 쉬면 바둑판에는 아무것도 보이지 않으므로 그렇다고 적는다.
function moveText() {
  const { lastMove } = current();
  if (!lastMove) return "처음 장면";
  return `${colorName(lastMove.color)} ${lastMove.pass ? "한 수 쉼" : `${index}수`}`;
}

function drawText() {
  const { captured } = current();
  const end = positions.length - 1;
  const turn = kifu && index === end ? "끝" : `${colorName(nextColor())} 차례`;
  element("status").textContent = situationAt(index) || moveText(); // 아직 읽지 않은 장면이면 형세를 모른다
  element("place").replaceChildren(...placeParts(index, end));
  element("captured").textContent = `${turn} · 따낸 돌 흑 ${captured[BLACK]} 백 ${captured[WHITE]}`;

  element("navigation").hidden = !kifu && index === 0; // 돌을 하나도 두지 않았으면 알려 줄 것도 무를 것도 없다
  element("undo").hidden = Boolean(kifu);
  element("walk").hidden = !kifu;
  slider.max = end;
  slider.value = index;
  element("first").disabled = element("previous").disabled = index === 0;
  element("next").disabled = element("last").disabled = index === end;
}

// "88 / 118수". 지금 보는 수를 굵게 적는다
function placeParts(number, end) {
  const strong = document.createElement("strong");
  strong.textContent = number;
  return [strong, ` / ${end}수`];
}

// 기보의 대국자와 덤, 규칙, 결과를 위쪽에 보여 준다.
function drawHeader() {
  document.querySelector(".about").hidden = !kifu;
  element("open").classList.toggle("primary", !kifu);
  if (!kifu) return void element("players").replaceChildren();
  element("players").replaceChildren(...playersText(kifu).flatMap((text, i) => {
    const player = document.createElement("span");
    player.append(stoneIcon(i === 0 ? "black" : "white"), text);
    return [player, " "];
  }));
  const rules = { korean: "한국룰", japanese: "일본룰", chinese: "중국룰" };
  const blackSetup = kifu.setup.filter((stone) => stone.color === BLACK).length;
  element("info").textContent = [
    kifu.result,
    blackSetup > 1 && kifu.firstColor === WHITE ? `${blackSetup}점 접바둑` : "",
    kifu.komi === null ? "덤 정보 없음" : `덤 ${pointsText(kifu.komi)}`,
    rules[kifu.rules] ?? kifu.rules,
  ].filter(Boolean).join(" · ");
}

// ───────── 3. 두어 보기: 누르면 돌을 놓는다 ─────────

// 지금 바둑판을 누르고 있는 손가락의 번호. 없으면 null
let activePointer = null;

boardSvg.addEventListener("pointerdown", (event) => {
  if (kifu || activePointer !== null || event.button !== 0) return; // 기보를 볼 때는 두지 않는다
  activePointer = event.pointerId;
  boardSvg.setPointerCapture(event.pointerId);
  notice = "";
  draw(pointAt(boardSvg, event));
});

boardSvg.addEventListener("pointermove", (event) => {
  if (event.pointerId === activePointer) draw(pointAt(boardSvg, event));
});

// 손을 떼는 순간 돌이 놓인다. 바둑판 밖에서 떼면 취소된다.
boardSvg.addEventListener("pointerup", (event) => {
  if (event.pointerId !== activePointer) return;
  activePointer = null;
  const point = pointAt(boardSvg, event);
  if (point) {
    const result = playMove(current(), { ...point, color: nextColor() });
    if (result.ok) {
      positions.push(result.position);
      index++;
    } else notice = REASONS[result.reason];
  }
  draw();
});

boardSvg.addEventListener("pointercancel", (event) => {
  if (event.pointerId !== activePointer) return;
  activePointer = null;
  draw();
});

element("undo").addEventListener("click", () => {
  positions.pop();
  index--;
  notice = "";
  draw();
});

// ───────── 4. 기보 열고 닫기 ─────────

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

    closeDiagram();
    kifu = opened;
    positions = built.positions;
    index = Math.min(number, positions.length - 1);
    notice = built.problem ? `${built.problem}번째 수를 둘 수 없어서 그 앞까지만 보여 드려요.` : "";
    const progress = openReview(kifu, positions, analysis);
    saveGame({ id: kifu.id, name, bytes, opened: Date.now(), progress });
    rememberPlace(kifu.id, index);
    drawHeader();
    scrollTo({ top: 0, behavior: "instant" });
  } catch (error) {
    if (!(error instanceof KifuError)) console.error(error);
    notice = "기보를 열지 못했어요. "
      + (error instanceof KifuError ? error.message : "파일을 다시 확인해 주세요.");
  }
  draw();
}

const readFile = async (file) => ({ name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) });

element("open").addEventListener("click", () => fileInput.click());

fileInput.addEventListener("change", () => {
  const file = fileInput.files[0];
  fileInput.value = ""; // 같은 파일을 다시 골라도 열리게 한다
  if (file) openGame(readFile(file));
});

function closeGame() {
  closeDiagram();
  closeReview();
  forgetPlace();
  kifu = null;
  positions = [newPosition()];
  index = 0;
  notice = "";
  drawHeader();
  draw();
  refreshRecent();
}

element("close").addEventListener("click", closeGame);

// 보관한 것을 모두 지운다. 보던 기보는 먼저 닫는다. 분석하던 중이면 멈추고, 지운 뒤에 다시 보관되지 않게 하려는 것이다.
// removeNetworks: 신경망을 지우는 함수. engine.js의 설명
async function clearLibrary(removeNetworks) {
  if (kifu) closeGame();
  const done = await Promise.all([clearGames(), removeNetworks()]);
  await refreshRecent();
  notice = done.every(Boolean) ? "보관한 것을 모두 지웠어요." : "다 지우지 못했어요. 한 번 더 해 보세요.";
  draw();
}

// ───────── 5. 기보 넘기기 ─────────

function goTo(number) {
  index = Math.max(0, Math.min(positions.length - 1, number));
  notice = "";
  rememberPlace(kifu.id, index);
  draw();
}

// 바둑판부터 end까지 한눈에 보이지 않으면 바둑판이 맨 위에 오게 화면을 넘긴다.
function showBoard(end = element("navigation")) {
  const { top } = boardSvg.getBoundingClientRect();
  const { bottom } = end.getBoundingClientRect();
  if (top < 0 || bottom > innerHeight) boardSvg.scrollIntoView({ behavior: "smooth", block: "start" });
}

slider.addEventListener("input", () => goTo(Number(slider.value)));
element("first").addEventListener("click", () => goTo(0));
element("previous").addEventListener("click", () => goTo(index - 1));
element("next").addEventListener("click", () => goTo(index + 1));
element("last").addEventListener("click", () => goTo(positions.length - 1));

// ───────── 6. 참고도 열고 닫기 ─────────

let scrolled = 0; // 참고도를 열기 전에 화면을 얼마나 넘겨 두었는지

function enterDiagram() {
  scrolled = scrollY;
  screen.style.setProperty("--scrolled", `${scrolled}px`);
  openDiagram(lessonAt(index));
  draw();
  showBoard(element("diagram"));
}

function leaveDiagram() {
  closeDiagram();
  draw();
  scrollTo({ top: scrolled, behavior: "instant" });
}

toggle.addEventListener("click", (event) => {
  if (event.detail > 1) return; // 빠르게 두 번 눌러도 열리자마자 닫히지 않게 한다
  if (diagramView()) leaveDiagram();
  else enterDiagram();
});

// ───────── 7. 계가 켜고 끄기 ─────────

// 켜 둔 채로 수를 넘기면 장면마다 다시 센다.
function toggleCount() {
  switchCount(!isCounting());
  draw();
  if (isCounting()) showBoard();
}

element("count-toggle").addEventListener("click", (event) => {
  if (event.detail <= 1) toggleCount(); // 빠르게 두 번 눌러도 켜지자마자 꺼지지 않게 한다
});

// ───────── 8. 키보드로 넘기기 ─────────

// PC에서는 방향키와 Home, End 키로도 넘긴다. 참고도에서는 참고도의 돌을 넘긴다. 참고도와 계가는 Esc로 닫는다.
document.addEventListener("keydown", (event) => {
  if (!kifu || event.altKey || event.ctrlKey || event.metaKey) return;
  if (event.target.closest("input, select, dialog")) return; // 슬라이더와 설정 창은 방향키를 스스로 쓴다
  const view = diagramView();
  if (event.key === "Escape") {
    if (view) leaveDiagram();
    else if (isCounting()) toggleCount();
    return;
  }
  const [now, end, go] = view ? [view.step, view.last, goToStep] : [index, positions.length - 1, goTo];
  const places = { ArrowLeft: now - 1, ArrowRight: now + 1, Home: 0, End: end };
  if (!(event.key in places)) return;
  event.preventDefault();
  go(places[event.key]);
});

// ───────── 9. 시작하기 ─────────

setUpDiagram({ redraw: () => draw() });
setUpPanel({ goTo, redraw: () => draw(), showBoard, clearLibrary });
setUpRecent({ openGame });
drawHeader();
draw();

// 기보를 닫지 않고 나갔으면 보던 자리를 다시 보여 준다.
refreshRecent().then((games) => {
  const place = lastPlace();
  const game = games.find(({ id }) => id === place?.id);
  if (game && !kifu) openGame(game, place.index);
});
