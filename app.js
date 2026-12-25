// ───────── 1. 기억하기: 바둑판은 숫자표다 ─────────

const SIZE = 19;
const EMPTY = 0;
const BLACK = 1;
const WHITE = 2;

// 지금까지 둔 수를 순서대로 적어 둔 목록. 예: { x: 3, y: 15, color: BLACK }
// x는 왼쪽에서, y는 위에서 몇 번째인지이고 0부터 센다.
const moves = [];

// 수 목록을 처음부터 다시 놓아서 19 x 19 숫자표를 만든다.
function makeBoard() {
  const board = [];
  for (let y = 0; y < SIZE; y++) {
    board.push(new Array(SIZE).fill(EMPTY));
  }
  for (const move of moves) {
    board[move.y][move.x] = move.color;
  }
  return board;
}

function nextColor() {
  return moves.length % 2 === 0 ? BLACK : WHITE;
}

// ───────── 2. 그리기: 숫자표를 그림으로 바꾼다 ─────────

const CELL = 20;      // 줄과 줄 사이 간격
const MARGIN = 13;    // 바둑판 가장자리 여백
const STONE = 9.6;    // 돌의 반지름
const FULL = CELL * (SIZE - 1) + MARGIN * 2;

const boardSvg = document.getElementById("board");
const statusText = document.getElementById("status");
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
  const board = makeBoard();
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
  const last = moves[moves.length - 1];
  if (last) {
    addCircle(last.x, last.y, 4.6, last.color === BLACK ? "last-on-black" : "last-on-white");
  }

  // 놓일 돌 미리 보기
  if (preview && board[preview.y][preview.x] === EMPTY) {
    addCircle(preview.x, preview.y, STONE, (nextColor() === BLACK ? "black" : "white") + " preview");
  }

  const turn = nextColor() === BLACK ? "흑" : "백";
  statusText.textContent = `${moves.length}수 · ${turn} 차례`;
  undoButton.disabled = moves.length === 0;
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
  if (point && makeBoard()[point.y][point.x] === EMPTY) {
    moves.push({ x: point.x, y: point.y, color: nextColor() });
  }
  draw();
});

boardSvg.addEventListener("pointercancel", (event) => {
  if (event.pointerId !== activePointer) return;
  activePointer = null;
  draw();
});

undoButton.addEventListener("click", () => {
  moves.pop();
  draw();
});

draw();
