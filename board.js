// 바둑판 그리기. 국면 하나를 받아 숫자표를 그림으로 바꾼다.

import { BLACK, EMPTY, SIZE, WHITE, opponent } from "./rules.js";
import { LAND, addMark, addShape, addSquare } from "./svg.js";

const CELL = 20;      // 줄과 줄 사이 간격
const MARGIN = 13;    // 바둑판 가장자리 여백
const STONE = 9.5;    // 돌의 반지름
const FULL = CELL * (SIZE - 1) + MARGIN * 2;

// 몇 번째 줄인지를 그림 속 위치로 바꾼다.
const toPosition = (line) => MARGIN + line * CELL;

const stoneName = (color) => (color === BLACK ? "black" : "white");

// grade:   마지막 수의 등급. 판정이 없으면 null
// preview: 손가락으로 누르고 있는 자리 { x, y, color, allowed }. 없으면 null
// land:    계가할 때만. 네모를 그릴 자리들 [{ x, y, color, sure }]. count.js의 marks
// diagram: 참고도일 때만. 없으면 null
//   numbers   번호를 매길 수들 [{ x, y, color }]. 앞에서부터 1, 2, 3
//   real      실전에서 둔 수 { x, y, pass, grade }. 그 돌이 있으면 등급을, 자리가 비어 있으면 ×를 그린다
//   triangles 설명에서 △라고 부르는 돌들 [{ x, y, color }]. 따낸 뒤에는 있던 자리에 그린다
//   squares   누구 땅이 될지 알려 줄 자리들 [{ x, y, color }]
export function drawBoard(svg, position, { grade = null, preview = null, land = [], diagram = null } = {}) {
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
  addShape(svg, "rect", { x: start, y: start, width: end - start, height: end - start, class: "edge" });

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

  // 누구 집이 될지. 돌 위에 있으면 그 돌은 죽은 돌이다
  for (const { x, y, color, sure } of land) {
    addSquare(svg, stoneName(color), toPosition(x), toPosition(y), sure ? LAND.sure : LAND.maybe);
  }

  if (diagram) drawDiagram(svg, board, diagram);
  // 마지막에 둔 돌 표시. 판정이 있으면 등급 표시를, 없으면 동그라미를 그린다.
  else if (lastMove && !lastMove.pass) {
    const { x, y, color } = lastMove;
    const square = land.find((mark) => mark.x === x && mark.y === y && mark.sure); // 큰 네모에 덮였으면 네모 위에 그린다
    if (grade) addMark(svg, grade, toPosition(x), toPosition(y));
    else addCircle(x, y, 4.6, `last-on-${stoneName(square ? square.color : color)}`);
  }

  // 놓일 돌 미리 보기. 둘 수 없는 자리에는 보여 주지 않는다.
  if (preview?.allowed) addCircle(preview.x, preview.y, STONE, `${stoneName(preview.color)} preview`);
}

// 한 자리에는 하나만 그린다. 번호, 실전의 수, 세모, 네모 순으로 앞선다.
function drawDiagram(svg, board, { numbers, real, triangles, squares }) {
  const nameOf = ({ x, y }) => `${x},${y}`;
  const isThere = ({ x, y, color }) => board[y][x] === color;
  // 같은 자리에 다시 두었으면 나중 번호만, 따낸 돌의 번호는 빼고 적는다
  const latest = new Map(numbers.map((move, i) => [nameOf(move), { ...move, number: i + 1 }]));
  const used = new Set([...latest.keys(), nameOf(real)]);

  for (const { x, y, color, number } of [...latest.values()].filter(isThere)) {
    const size = number < 10 ? 13 : 11;
    addShape(svg, "text", { x: toPosition(x), y: toPosition(y) + size * 0.36, "font-size": size, class: `number-on-${stoneName(color)}` }, `${number}`);
  }

  for (const stone of triangles.filter((stone) => !used.has(nameOf(stone)))) {
    const [x, y] = [toPosition(stone.x), toPosition(stone.y)];
    // 돌 위에서는 잘 보이게 반대 색으로, 따낸 자리에서는 따낸 돌의 색으로
    const color = isThere(stone) ? opponent(stone.color) : stone.color;
    addShape(svg, "path", { d: `M${x} ${y - 5.6}l4.9 8.4h-9.8z`, class: `triangle-${stoneName(color)}` });
    used.add(nameOf(stone));
  }

  for (const { x, y, color } of squares.filter((square) => !used.has(nameOf(square)))) {
    addSquare(svg, stoneName(color), toPosition(x), toPosition(y), 7);
  }

  if (real.pass || latest.has(nameOf(real))) return;
  const [x, y] = [toPosition(real.x), toPosition(real.y)];
  if (board[real.y][real.x] !== EMPTY) addMark(svg, real.grade, x, y);
  else addShape(svg, "path", { d: `M${x - 4.5} ${y - 4.5}l9 9m0 -9l-9 9`, class: "cross" });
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
