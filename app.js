import { BLACK, WHITE, newPosition, opponent, playMove } from "./rules.js";
import { KifuError, buildPositions, pointsText, readKifu } from "./kifu.js";
import { drawBoard, pointAt } from "./board.js";
import { closeReview, drawPanel, openReview, setUpPanel, situationAt, verdictAt } from "./panel.js";
import { markIcon } from "./svg.js";

// ───────── 1. 기억하기: 국면을 순서대로 쌓아 둔다 ─────────

// positions[0]은 처음 국면, positions[1]은 1수를 둔 뒤의 국면이다.
let positions = [newPosition()];
// 지금 보고 있는 국면이 몇 번째인지
let index = 0;
// 열어 둔 기보. null이면 직접 두어 보는 판이다.
let kifu = null;
// 바둑판 아래에 보여 줄 안내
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
const colorName = (color) => (color === BLACK ? "흑" : "백");

// point: 손가락으로 누르고 있는 자리. 없으면 null
function draw(point = null) {
  const verdict = kifu && verdictAt(index);
  const color = nextColor();
  const preview = point && { ...point, color, allowed: playMove(current(), { ...point, color }).ok };
  drawBoard(boardSvg, current(), { grade: verdict?.grade, preview });
  boardSvg.classList.toggle("reading", Boolean(kifu));
  element("message").replaceChildren(...(verdict?.grade ? [markIcon(verdict.grade)] : []), verdict?.text ?? passText() ?? notice);
  drawText();
  drawPanel(index);
}

// 마지막 수가 한 수 쉰 것이면 그렇다고 알려 준다. 바둑판에는 아무것도 보이지 않기 때문이다.
function passText() {
  const { lastMove } = current();
  return lastMove?.pass ? `${colorName(lastMove.color)} 한 수 쉼` : null;
}

function drawText() {
  const { captured } = current();
  const end = positions.length - 1;
  const place = kifu ? `${index} / ${end}수` : `${index}수`;
  const turn = kifu && index === end ? "끝" : `${colorName(nextColor())} 차례`;
  element("status").textContent = [place, situationAt(index)].filter(Boolean).join(" · ");
  element("captured").textContent = `${turn} · 따낸 돌 흑 ${captured[BLACK]} 백 ${captured[WHITE]}`;

  element("undo").hidden = Boolean(kifu);
  element("undo").disabled = index === 0;
  element("close").hidden = !kifu;
  element("navigation").hidden = !kifu;
  slider.max = end;
  slider.value = index;
  element("first").disabled = element("previous").disabled = index === 0;
  element("next").disabled = element("last").disabled = index === end;
}

// 기보의 대국자와 덤, 규칙, 결과를 위쪽에 보여 준다.
function drawHeader() {
  if (!kifu) {
    element("players").textContent = "bija";
    element("info").textContent = "기보를 열거나 직접 두어 보세요.";
    return;
  }
  const player = ({ name, rank }, color) => `${colorName(color)} ${[name, rank].filter(Boolean).join(" ") || "이름 없음"}`;
  element("players").textContent = `${player(kifu.black, BLACK)}\n${player(kifu.white, WHITE)}`;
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

// ───────── 4. 기보 열고 넘기기 ─────────

function goTo(number) {
  index = Math.max(0, Math.min(positions.length - 1, number));
  draw();
}

// 바둑판이 화면 밖에 있으면 보이는 곳까지 화면을 넘긴다.
function showBoard() {
  const { top, bottom } = boardSvg.getBoundingClientRect();
  if (top < 0 || bottom > innerHeight) boardSvg.scrollIntoView({ behavior: "smooth", block: "start" });
}

element("open").addEventListener("click", () => fileInput.click());

fileInput.addEventListener("change", async () => {
  const file = fileInput.files[0];
  fileInput.value = ""; // 같은 파일을 다시 골라도 열리게 한다
  if (!file) return;
  try {
    const opened = readKifu(new Uint8Array(await file.arrayBuffer()));
    const built = buildPositions(opened);
    kifu = opened;
    positions = built.positions;
    index = 0;
    notice = built.problem ? `${built.problem}번째 수를 둘 수 없어서 그 앞까지만 보여 드려요.` : "";
    openReview(kifu, positions);
    drawHeader();
  } catch (error) {
    if (!(error instanceof KifuError)) console.error(error);
    notice = "기보를 열지 못했어요. "
      + (error instanceof KifuError ? error.message : "파일을 다시 확인해 주세요.");
  }
  draw();
});

element("close").addEventListener("click", () => {
  closeReview();
  kifu = null;
  positions = [newPosition()];
  index = 0;
  notice = "";
  drawHeader();
  draw();
});

slider.addEventListener("input", () => goTo(Number(slider.value)));
element("first").addEventListener("click", () => goTo(0));
element("previous").addEventListener("click", () => goTo(index - 1));
element("next").addEventListener("click", () => goTo(index + 1));
element("last").addEventListener("click", () => goTo(positions.length - 1));

// PC에서는 방향키와 Home, End 키로도 넘긴다.
document.addEventListener("keydown", (event) => {
  const places = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: positions.length - 1 };
  if (!(event.key in places) || !kifu || event.altKey || event.ctrlKey || event.metaKey) return;
  if (event.target.closest("input, select, dialog")) return; // 슬라이더와 설정 창은 방향키를 스스로 쓴다
  event.preventDefault();
  goTo(places[event.key]);
});

setUpPanel({ goTo, redraw: () => draw(), showBoard });
drawHeader();
draw();
