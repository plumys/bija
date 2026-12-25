// 계가 계산을 확인한다. 실행: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { BLACK, SIZE, WHITE, newPosition } from "../rules.js";
import { countTerritory, toLand } from "../count.js";

const korean = { rules: "korean", given: 6.5 };
const at = (x, y) => y * SIZE + x;

// 왼쪽은 흑, 오른쪽은 백이 차지한 판. 가운데 한 줄은 주인이 없다. 한쪽 집은 8 x 19 = 152집
function divided({ captured = [0, 0], lead = -6.5 } = {}) {
  const position = newPosition();
  position.captured = { [BLACK]: captured[0], [WHITE]: captured[1] };
  const owners = new Int8Array(SIZE * SIZE);
  for (let y = 0; y < SIZE; y++) {
    position.board[y][8] = BLACK;
    position.board[y][10] = WHITE;
    for (let x = 0; x < SIZE; x++) owners[at(x, y)] = Math.sign(9 - x) * 98;
  }
  return { position, land: { lead, winRate: 0.5, owners } };
}

test("확정가와 잡은 돌, 덤을 더해 집을 센다", () => {
  const { position, land } = divided({ captured: [3, 5], lead: -7.2 });
  position.board[2][2] = WHITE; // 흑 땅 안의 죽은 돌
  const { lead, black, white, marks } = countTerritory(position, land, korean);
  assert.deepEqual(black, { total: 156, sure: 152, maybe: 0, taken: 4, komi: 0 });
  assert.deepEqual(white, { total: 163.5, sure: 152, maybe: 0, taken: 5, komi: 6.5 });
  assert.equal(lead, -7.5);
  assert.equal(marks.length, 304, "가운데 줄과 산 돌에는 그리지 않는다");
  assert.deepEqual(marks.find(({ x, y }) => x === 2 && y === 2), { x: 2, y: 2, color: BLACK, sure: true });
});

test("덜 기운 자리는 작은 네모를 그리고 기운 만큼만 센다", () => {
  const { position, land } = divided({ lead: -4.6 });
  // 흑 확정가 네 곳이 흔들린다: 흑 쪽 0.6 + 0.5 + 0.2, 백 쪽 0.4
  [60, 50, 20, -40].forEach((value, x) => { land.owners[at(x, 0)] = value; });
  const { lead, black, white, marks } = countTerritory(position, land, korean);
  assert.equal(black.sure, 148);
  assert.equal(lead, -4.5, "덤이 6.5집이면 차이는 반집으로 끝난다");
  assert.equal(black.total - white.total, lead);
  assert.deepEqual([black.maybe, white.maybe], [6, 0], "세력집은 0보다 작아지지 않는다");
  const top = marks.filter(({ x, y }) => y === 0 && x < 4);
  assert.deepEqual(top, [
    { x: 0, y: 0, color: BLACK, sure: false },
    { x: 1, y: 0, color: BLACK, sure: false },
    { x: 3, y: 0, color: WHITE, sure: false },
  ]);
});

test("살지 죽을지 모르는 돌은 잡았을 때의 두 집을 기운 만큼 센다", () => {
  const { position, land } = divided({ lead: 13.5 });
  // 백돌 스무 개가 흑 땅 쪽으로 절반쯤 기울었다: 하나에 1 + 0.5집
  for (let i = 0; i < 20; i++) {
    position.board[i % SIZE][11 + Math.floor(i / SIZE)] = WHITE;
    land.owners[at(11 + Math.floor(i / SIZE), i % SIZE)] = 50;
  }
  const { black, white, marks } = countTerritory(position, land, korean);
  // 흑 152, 백 132. 엔진은 흑이 덤을 빼고 20집 앞섰다고 하니 세력집 30은 똑같이 나눈다
  assert.deepEqual([black.sure, black.maybe, white.sure, white.maybe], [152, 15, 132, 15]);
  assert.equal(marks.filter(({ sure, color }) => !sure && color === BLACK).length, 20);

  // 백돌이 살 것 같아도 조금은 흑의 몫이 있다
  for (let i = 0; i < 20; i++) land.owners[at(11 + Math.floor(i / SIZE), i % SIZE)] = -50;
  const alive = countTerritory(position, land, korean);
  assert.deepEqual([alive.black.maybe, alive.white.maybe], [5, 5]);
  assert.equal(alive.marks.length, 152 + 132, "산 것 같은 돌에는 그리지 않는다");
});

test("끝난 판이면 엔진의 어림보다 센 것을 믿는다", () => {
  const { position, land } = divided({ lead: -7.3 });
  land.owners[at(9, 0)] = 70; // 주인 없는 자리는 어느 쪽으로든 조금 기울기도 한다
  land.owners[at(9, 1)] = -50;
  const { lead, black, white } = countTerritory(position, land, korean);
  assert.deepEqual([lead, black.maybe, white.maybe], [-6.5, 1, 1]);
  // 둘이 많이 다르면 엔진이 무언가를 더 본 것이다
  assert.equal(countTerritory(position, { ...land, lead: -9.3 }, korean).lead, -9.5);
  // 중국룰은 판 위의 돌도 세므로 한 집 차이가 날 수 있다
  assert.equal(countTerritory(position, { ...land, lead: -7.3 }, { rules: "chinese", given: 6.5 }).lead, -7.5);
});

test("덤이 없으면 차이가 한 집 단위이고, 비길 수도 있다", () => {
  const { position, land } = divided({ lead: 0.3 });
  assert.equal(countTerritory(position, land, { rules: "korean", given: 0 }).lead, 0);
  assert.equal(countTerritory(position, { ...land, lead: -11.4 }, { rules: "korean", given: 0 }).lead, -11);
});

test("엔진이 읽은 땅을 보관하기 좋게 정수로 바꾼다", () => {
  const owners = new Float32Array(SIZE * SIZE);
  owners.set([1, -1, 0.456, -0.004]);
  const land = toLand({ lead: 1.5, winRate: 0.6, visits: 16, candidates: [], owners });
  assert.deepEqual(Object.keys(land), ["lead", "winRate", "owners"]);
  assert.ok(land.owners instanceof Int8Array);
  assert.deepEqual([...land.owners.slice(0, 4)], [100, -100, 46, 0]);
});
