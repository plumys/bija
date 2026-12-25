import { BLACK, SIZE, WHITE, newPosition, opponent, playMove } from "./rules.js";
import { KifuError, buildPositions, pointsText, readKifu } from "./kifu.js";

// ───────── 1. 기억하기: 국면을 순서대로 쌓아 둔다 ─────────

// positions[0]은 처음 국면, positions[1]은 1수를 둔 뒤의 국면이다.
let positions = [newPosition()];
// 지금 보고 있는 국면이 몇 번째인지
let index = 0;
// 열어 둔 기보. null이면 직접 두어 보는 판이다.
let kifu = null;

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

// ───────── 2. 그리기: 숫자표를 그림으로 바꾼다 ─────────

const CELL = 20;      // 줄과 줄 사이 간격
const MARGIN = 13;    // 바둑판 가장자리 여백
const STONE = 9.6;    // 돌의 반지름
const FULL = CELL * (SIZE - 1) + MARGIN * 2;

const boardSvg = document.getElementById("board");
const statusText = document.getElementById("status");
const capturedText = document.getElementById("captured");
const messageText = document.getElementById("message");
const undoButton = document.getElementById("undo");
const closeButton = document.getElementById("close");
const playersText = document.getElementById("players");
const infoText = document.getElementById("info");
const fileInput = document.getElementById("file");
const navigation = document.getElementById("navigation");
const slider = document.getElementById("slider");
const stepButtons = {
  first: document.getElementById("first"),
  previous: document.getElementById("previous"),
  next: document.getElementById("next"),
  last: document.getElementById("last"),
};

boardSvg.setAttribute("viewBox", `0 0 ${FULL} ${FULL}`);

// 몇 번째 줄인지를 그림 속 위치로 바꾼다.
function toPosition(index) {
  return MARGIN + index * CELL;
}

// 선이나 원 같은 도형 하나를 만들어 바둑판에 붙인다.
function addShape(name, attributes) {
  const shape = document.createElementNS("http://www.w3.org/2000/svg", name);
  for (const key in attributes) {
    shape.setAttribute(key, attributes[key]);
  }
  boardSvg.append(shape);
}

function addLine(x1, y1, x2, y2, className) {
  addShape("line", { x1, y1, x2, y2, class: className });
}

function addCircle(x, y, r, className) {
  addShape("circle", { cx: toPosition(x), cy: toPosition(y), r, class: className });
}

// preview: 손가락으로 누르고 있는 자리. 없으면 null
function draw(preview = null) {
  const { board, captured, lastMove } = current();
  const start = toPosition(0);
  const end = toPosition(SIZE - 1);
  boardSvg.replaceChildren();

  // 줄 19개씩
  for (let i = 0; i < SIZE; i++) {
    addLine(start, toPosition(i), end, toPosition(i), "line");
    addLine(toPosition(i), start, toPosition(i), end, "line");
  }

  // 화점 9개
  for (const y of [3, 9, 15]) {
    for (const x of [3, 9, 15]) {
      addCircle(x, y, 2.2, "star");
    }
  }

  // 누르고 있는 자리를 알려 주는 십자선
  if (preview) {
    addLine(start, toPosition(preview.y), end, toPosition(preview.y), "guide");
    addLine(toPosition(preview.x), start, toPosition(preview.x), end, "guide");
  }

  // 돌
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      if (board[y][x] === BLACK) addCircle(x, y, STONE, "black");
      if (board[y][x] === WHITE) addCircle(x, y, STONE, "white");
    }
  }

  // 마지막에 둔 돌 표시
  if (lastMove && !lastMove.pass) {
    addCircle(lastMove.x, lastMove.y, 4.6, lastMove.color === BLACK ? "last-on-black" : "last-on-white");
  }

  // 놓일 돌 미리 보기. 둘 수 없는 자리에는 보여 주지 않는다.
  if (preview && playMove(current(), { ...preview, color: nextColor() }).ok) {
    addCircle(preview.x, preview.y, STONE, (nextColor() === BLACK ? "black" : "white") + " preview");
  }

  drawText();
}

function drawText() {
  const { captured, lastMove } = current();
  const end = positions.length - 1;
  const turn = colorName(nextColor());
  const place = kifu ? `${index} / ${end}수` : `${index}수`;
  const passed = lastMove?.pass ? ` · ${colorName(lastMove.color)} 한 수 쉼` : "";
  statusText.textContent = kifu && index === end ? `${place} · 끝${passed}` : `${place} · ${turn} 차례${passed}`;
  capturedText.textContent = `따낸 돌: 흑 ${captured[BLACK]} · 백 ${captured[WHITE]}`;

  undoButton.hidden = Boolean(kifu);
  undoButton.disabled = index === 0;
  closeButton.hidden = !kifu;
  navigation.hidden = !kifu;
  slider.max = end;
  slider.value = index;
  stepButtons.first.disabled = stepButtons.previous.disabled = index === 0;
  stepButtons.next.disabled = stepButtons.last.disabled = index === end;
}

function colorName(color) {
  return color === BLACK ? "흑" : "백";
}

// 기보의 대국자와 덤, 규칙, 결과를 위쪽에 보여 준다.
function drawHeader() {
  if (!kifu) {
    playersText.textContent = "bija";
    infoText.textContent = "기보를 열거나 직접 두어 보세요.";
    return;
  }
  const player = ({ name, rank }, color) => `${colorName(color)} ${[name, rank].filter(Boolean).join(" ") || "이름 없음"}`;
  playersText.textContent = `${player(kifu.black, BLACK)}\n${player(kifu.white, WHITE)}`;
  const rules = { korean: "한국룰", japanese: "일본룰", chinese: "중국룰" };
  const blackSetup = kifu.setup.filter((stone) => stone.color === BLACK).length;
  infoText.textContent = [
    kifu.result,
    blackSetup > 1 && kifu.firstColor === WHITE ? `${blackSetup}점 접바둑` : "",
    kifu.komi === null ? "덤 정보 없음" : `덤 ${pointsText(kifu.komi)}`,
    rules[kifu.rules] ?? kifu.rules,
  ].filter(Boolean).join(" · ");
}

// ───────── 3. 움직이기: 누르면 돌을 놓는다 ─────────

// 누른 곳에서 가장 가까운 교차점을 찾는다. 바둑판 밖이면 null
function findPoint(event) {
  const box = boardSvg.getBoundingClientRect();
  const scale = FULL / box.width;
  const x = Math.round(((event.clientX - box.left) * scale - MARGIN) / CELL);
  const y = Math.round(((event.clientY - box.top) * scale - MARGIN) / CELL);
  const inside = x >= 0 && x < SIZE && y >= 0 && y < SIZE;
  return inside ? { x, y } : null;
}

// 지금 바둑판을 누르고 있는 손가락의 번호. 없으면 null
let activePointer = null;

boardSvg.addEventListener("pointerdown", (event) => {
  if (kifu || activePointer !== null || event.button !== 0) return; // 기보를 볼 때는 두지 않는다
  activePointer = event.pointerId;
  boardSvg.setPointerCapture(event.pointerId);
  messageText.textContent = "";
  draw(findPoint(event));
});

boardSvg.addEventListener("pointermove", (event) => {
  if (event.pointerId === activePointer) draw(findPoint(event));
});

// 손을 떼는 순간 돌이 놓인다. 바둑판 밖에서 떼면 취소된다.
boardSvg.addEventListener("pointerup", (event) => {
  if (event.pointerId !== activePointer) return;
  activePointer = null;
  const point = findPoint(event);
  if (point) {
    const result = playMove(current(), { ...point, color: nextColor() });
    if (result.ok) {
      positions.push(result.position);
      index++;
    } else messageText.textContent = REASONS[result.reason];
  }
  draw();
});

boardSvg.addEventListener("pointercancel", (event) => {
  if (event.pointerId !== activePointer) return;
  activePointer = null;
  draw();
});

undoButton.addEventListener("click", () => {
  positions.pop();
  index--;
  messageText.textContent = "";
  draw();
});

// ───────── 4. 기보 열고 넘기기 ─────────

function goTo(number) {
  index = Math.max(0, Math.min(positions.length - 1, number));
  draw();
}

document.getElementById("open").addEventListener("click", () => fileInput.click());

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
    messageText.textContent = built.problem
      ? `${built.problem}번째 수를 둘 수 없어서 그 앞까지만 보여 드려요.`
      : "";
    drawHeader();
    draw();
  } catch (error) {
    if (!(error instanceof KifuError)) console.error(error);
    messageText.textContent = "기보를 열지 못했어요. "
      + (error instanceof KifuError ? error.message : "파일을 다시 확인해 주세요.");
  }
});

closeButton.addEventListener("click", () => {
  kifu = null;
  positions = [newPosition()];
  index = 0;
  messageText.textContent = "";
  drawHeader();
  draw();
});

slider.addEventListener("input", () => goTo(Number(slider.value)));
stepButtons.first.addEventListener("click", () => goTo(0));
stepButtons.previous.addEventListener("click", () => goTo(index - 1));
stepButtons.next.addEventListener("click", () => goTo(index + 1));
stepButtons.last.addEventListener("click", () => goTo(positions.length - 1));

drawHeader();
draw();
