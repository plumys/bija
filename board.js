// 바둑판 그리기. 국면 하나를 받아 숫자표를 그림으로 바꾼다.

import { BLACK, SIZE, WHITE } from "./rules.js";
import { addMark, addShape } from "./svg.js";

const CELL = 20;      // 줄과 줄 사이 간격
const MARGIN = 13;    // 바둑판 가장자리 여백
const STONE = 9.6;    // 돌의 반지름
const FULL = CELL * (SIZE - 1) + MARGIN * 2;

// 몇 번째 줄인지를 그림 속 위치로 바꾼다.
const toPosition = (line) => MARGIN + line * CELL;

const stoneName = (color) => (color === BLACK ? "black" : "white");

// grade:   마지막 수의 등급. 판정이 없으면 null
// preview: 손가락으로 누르고 있는 자리 { x, y, color, allowed }. 없으면 null
export function drawBoard(svg, position, { grade = null, preview = null } = {}) {
  const { board, lastMove } = position;
  const start = toPosition(0);
  const end = toPosition(SIZE - 1);
  const addLine = (x1, y1, x2, y2, className) => addShape(svg, "line", { x1, y1, x2, y2, class: className });
  const addCircle = (x, y, r, className) => addShape(svg, "circle", { cx: toPosition(x), cy: toPosition(y), r, class: className });

  svg.setAttribute("viewBox", `0 0 ${FULL} ${FULL}`);
  svg.replaceChildren();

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

  // 마지막에 둔 돌 표시. 판정이 있으면 등급 표시를, 없으면 동그라미를 그린다.
  if (lastMove && !lastMove.pass) {
    if (grade) addMark(svg, grade, toPosition(lastMove.x), toPosition(lastMove.y));
    else addCircle(lastMove.x, lastMove.y, 4.6, `last-on-${stoneName(lastMove.color)}`);
  }

  // 놓일 돌 미리 보기. 둘 수 없는 자리에는 보여 주지 않는다.
  if (preview?.allowed) addCircle(preview.x, preview.y, STONE, `${stoneName(preview.color)} preview`);
}

// 누른 곳에서 가장 가까운 교차점을 찾는다. 바둑판 밖이면 null
export function pointAt(svg, event) {
  const box = svg.getBoundingClientRect();
  const scale = FULL / box.width;
  const x = Math.round(((event.clientX - box.left) * scale - MARGIN) / CELL);
  const y = Math.round(((event.clientY - box.top) * scale - MARGIN) / CELL);
  const inside = x >= 0 && x < SIZE && y >= 0 && y < SIZE;
  return inside ? { x, y } : null;
}
