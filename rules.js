// 바둑 규칙. 화면과 상관없이 "이 자리에 두면 판이 어떻게 되는가"만 계산한다.

export const SIZE = 19;
export const EMPTY = 0;
export const BLACK = 1;
export const WHITE = 2;

export function opponent(color) {
  return color === BLACK ? WHITE : BLACK;
}

// 한 국면(판의 상태)은 이렇게 생겼다.
//   board    19 x 19 숫자표. board[y][x]
//   captured 각 색이 따낸 돌 수. captured[BLACK]은 흑이 따낸 백돌 수
//   ko       패 때문에 바로 둘 수 없는 자리와 그 색. 없으면 null
//   lastMove 마지막에 둔 수. 없으면 null. 한 수 쉬었으면 { pass: true, color }
export function newPosition() {
  return {
    board: Array.from({ length: SIZE }, () => new Array(SIZE).fill(EMPTY)),
    captured: { [BLACK]: 0, [WHITE]: 0 },
    ko: null,
    lastMove: null,
  };
}

// 상하좌우로 붙어 있는 자리. 판 밖은 뺀다.
function neighbors(x, y) {
  return [
    { x: x - 1, y },
    { x: x + 1, y },
    { x, y: y - 1 },
    { x, y: y + 1 },
  ].filter((p) => p.x >= 0 && p.x < SIZE && p.y >= 0 && p.y < SIZE);
}

// 한 돌에서 시작해, 이어진 같은 색 돌 전부와 그 활로를 찾는다.
export function findGroup(board, x, y) {
  const color = board[y][x];
  const stones = [{ x, y }];
  const liberties = [];
  const visited = new Set([y * SIZE + x]); // 이미 살펴본 자리

  // stones에 새 돌이 추가되면 그 돌의 이웃도 이어서 살펴본다.
  for (const stone of stones) {
    for (const next of neighbors(stone.x, stone.y)) {
      const id = next.y * SIZE + next.x;
      if (visited.has(id)) continue;
      const found = board[next.y][next.x];
      if (found === EMPTY) {
        visited.add(id);
        liberties.push(next);
      } else if (found === color) {
        visited.add(id);
        stones.push(next);
      }
    }
  }
  return { stones, liberties };
}

// 한 수를 둔다. 원래 국면은 그대로 두고 새 국면을 만들어 돌려준다.
//   둘 수 있으면 { ok: true, position }
//   못 두면      { ok: false, reason }  reason: "occupied" | "ko" | "suicide"
export function playMove(position, { x, y, color }) {
  if (position.board[y][x] !== EMPTY) return { ok: false, reason: "occupied" };

  const { ko } = position;
  if (ko && ko.x === x && ko.y === y && ko.color === color) return { ok: false, reason: "ko" };

  const board = position.board.map((row) => [...row]);
  board[y][x] = color;

  // 1. 먼저 활로가 없어진 상대 돌을 따낸다.
  const taken = [];
  for (const next of neighbors(x, y)) {
    if (board[next.y][next.x] !== opponent(color)) continue;
    const group = findGroup(board, next.x, next.y);
    if (group.liberties.length > 0) continue;
    for (const stone of group.stones) {
      board[stone.y][stone.x] = EMPTY;
      taken.push(stone);
    }
  }

  // 2. 그런 다음 내 활로를 센다. 하나도 없으면 착수 금지다.
  const mine = findGroup(board, x, y);
  if (mine.liberties.length === 0) return { ok: false, reason: "suicide" };

  // 3. 한 점을 따낸 돌이 홀로 단수에 몰려 있으면 패다.
  //    상대는 방금 따낸 자리에 바로 되따낼 수 없다.
  const isKo = taken.length === 1 && mine.stones.length === 1 && mine.liberties.length === 1;

  return {
    ok: true,
    position: {
      board,
      captured: { ...position.captured, [color]: position.captured[color] + taken.length },
      ko: isKo ? { ...taken[0], color: opponent(color) } : null,
      lastMove: { x, y, color },
    },
  };
}

// 한 수 쉰다. 돌은 그대로이고, 패로 막혀 있던 자리가 풀린다.
export function passMove(position, color) {
  return { ...position, ko: null, lastMove: { pass: true, color } };
}
