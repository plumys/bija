import { BLACK, SIZE, WHITE, newPosition, playMove } from "./rules.js";

// ───────── 1. 기억하기: 국면을 순서대로 쌓아 둔다 ─────────

// positions[0]은 빈 판, positions[1]은 1수를 둔 뒤의 국면이다.
// 무르기는 맨 뒤의 국면을 하나 빼는 것이다. 따낸 돌도 저절로 돌아온다.
const positions = [newPosition()];

function current() {
  return positions[positions.length - 1];
}

function moveCount() {
  return positions.length - 1;
}

function nextColor() {
  return moveCount() % 2 === 0 ? BLACK : WHITE;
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
  if (lastMove) {
    addCircle(lastMove.x, lastMove.y, 4.6, lastMove.color === BLACK ? "last-on-black" : "last-on-white");
  }

  // 놓일 돌 미리 보기. 둘 수 없는 자리에는 보여 주지 않는다.
  if (preview && playMove(current(), { ...preview, color: nextColor() }).ok) {
    addCircle(preview.x, preview.y, STONE, (nextColor() === BLACK ? "black" : "white") + " preview");
  }

  const turn = nextColor() === BLACK ? "흑" : "백";
  statusText.textContent = `${moveCount()}수 · ${turn} 차례`;
  capturedText.textContent = `따낸 돌: 흑 ${captured[BLACK]} · 백 ${captured[WHITE]}`;
  undoButton.disabled = moveCount() === 0;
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
  if (activePointer !== null || event.button !== 0) return;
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
    if (result.ok) positions.push(result.position);
    else messageText.textContent = REASONS[result.reason];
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
  messageText.textContent = "";
  draw();
});

draw();
