// 수 하나가 판에서 어떤 일을 하는지, 돌의 모양만 보고 확실히 알 수 있는 것을 찾는다. 계산만 한다.
//
// 누구 땅이 될지 견주어도 까닭이 또렷하지 않을 때, 적어도 어떤 수인지는 말해 주려고 쓴다. 초반이 특히 그렇다.

import { EMPTY, SIZE, findGroup, opponent, playMove } from "./rules.js";
import { distance } from "./variation.js";

const CORNER = 6;    // 귀에서 6줄까지를 그 귀로 본다. 0부터 센다
const OPENING = 40;  // 판에 놓인 돌이 이보다 적으면 초반으로 본다
const WIDE = 3;      // 3줄 안에 돌이 없으면 비어 있는 넓은 곳이다

const everyPoint = Array.from({ length: SIZE * SIZE }, (_, i) => ({ x: i % SIZE, y: Math.floor(i / SIZE) }));
// 가장자리에서 몇 번째 줄인지. 1선이 0이다
const lineOf = (place) => Math.min(place, SIZE - 1 - place);

// position에서 move를 두는 수가 어떤 수인지. 말할 것이 없으면 null
//   { kind: "capture" | "atari", stones }  상대 돌들을 따낸다 | 단수로 몬다
//   { kind: "save", stones }               단수에 몰린 내 돌들을 달아나게 한다
//   { kind: "connect" | "cut" }            떨어져 있던 내 돌을 잇는다 | 상대 돌이 이어지는 자리를 끊는다
//   { kind: "corner" }                     빈 귀를 차지한다
//   { kind: "enclose" }                    내 돌 하나가 있는 귀를 굳힌다
//   { kind: "approach" | "invade" }        상대 돌 하나가 있는 귀에 걸친다 | 3·3으로 파고든다
//   { kind: "edge" | "center" }            초반인데 1선이나 2선에 둔다 | 귀와 변을 두고 가운데에 둔다
//   { kind: "wide" }                       둘레가 비어 있는 넓은 곳에 둔다
export function shapeOf(position, move) {
  if (!move || move.pass) return null;
  const { board } = position;
  const result = playMove(position, move);
  if (!result.ok) return null;
  const next = result.position.board;
  const foe = opponent(move.color);

  // 붙어 있는 돌들을 색깔별로, 이어진 것끼리 묶는다
  const around = everyPoint.filter((point) => Math.abs(point.x - move.x) + Math.abs(point.y - move.y) === 1);
  const chainsOf = (color) => {
    const chains = [];
    for (const { x, y } of around) {
      if (board[y][x] !== color || chains.some(({ stones }) => stones.some((stone) => stone.x === x && stone.y === y))) continue;
      chains.push(findGroup(board, x, y));
    }
    return chains;
  };
  const stonesIn = (chains) => chains.flatMap(({ stones }) => stones);
  const libertiesAfter = ({ stones: [{ x, y }] }) => findGroup(next, x, y).liberties.length;
  const mine = chainsOf(move.color);
  const theirs = chainsOf(foe);

  const captured = theirs.filter(({ liberties }) => liberties.length === 1);
  if (captured.length > 0) return { kind: "capture", stones: stonesIn(captured) };
  const alive = libertiesAfter({ stones: [move] }) > 1; // 두자마자 단수에 몰리는 수라면 좋게 말하지 않는다
  if (alive) {
    const saved = mine.filter(({ liberties }) => liberties.length === 1);
    if (saved.length > 0) return { kind: "save", stones: stonesIn(saved) };
    const pressed = theirs.filter((chain) => libertiesAfter(chain) === 1);
    if (pressed.length > 0) return { kind: "atari", stones: stonesIn(pressed) };
    if (theirs.length > 1) return { kind: "cut" };
    if (mine.length > 1) return { kind: "connect" };
  }
  return placeOf(board, move);
}

// 다른 돌과 붙지 않았을 때, 판의 어디에 두었는지로 말할 수 있는 것
function placeOf(board, move) {
  const [low, high] = [lineOf(move.x), lineOf(move.y)].sort((a, b) => a - b);
  const stones = everyPoint.filter(({ x, y }) => board[y][x] !== EMPTY);

  if (low >= 2 && low <= 4 && high <= CORNER) {
    const isSameSide = (axis, point) => point[axis] < SIZE / 2 === move[axis] < SIZE / 2;
    const here = stones.filter((stone) => lineOf(stone.x) <= CORNER && lineOf(stone.y) <= CORNER && isSameSide("x", stone) && isSameSide("y", stone));
    if (here.length === 0 && high <= 4) return { kind: "corner" };
    if (here.length === 1) {
      const [{ x, y }] = here;
      if (board[y][x] !== move.color && low === 2 && high === 2) return { kind: "invade" };
      if (distance({ x, y }, move) > 1) return { kind: board[y][x] === move.color ? "enclose" : "approach" };
    }
  }
  if (stones.length < OPENING && stones.every((stone) => distance(stone, move) > WIDE)) {
    if (low <= 1) return { kind: "edge" };
    if (low >= 5) return { kind: "center" };
    return { kind: "wide" };
  }
  return null;
}
