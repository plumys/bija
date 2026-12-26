// 수가 왜 좋고 나쁜지 찾는다. 두 참고도의 끝을 견주고, 규칙으로 확실히 알 수 있는 것을 모은다. 계산만 한다.
//
// owners는 두 참고도의 끝에서 어느 자리가 누구 땅이 될지에 대한 엔진의 생각이다.
//   owners.better, owners.worse  361개. 왼쪽 위부터 한 줄씩. 1이면 흑 땅, -1이면 백 땅, 0이면 반반

import { BLACK, EMPTY, SIZE, WHITE, findGroup, opponent } from "./rules.js";
import { distance } from "./variation.js";

const CHANGED = 0.4;  // 한 자리의 주인이 이만큼 달라지면 바뀐 곳으로 본다. 완전히 뒤집히면 2
const OWNED = 0.4;    // 한 자리가 이만큼 한쪽 것이면 그쪽 땅으로 본다. 돌이 놓인 자리라면 그 돌의 생사가 정해진 것이다
const AREA = 4;       // 바뀐 집이 이보다 적은 곳은 다루지 않는다
const TURNED = 0.5;   // 돌의 생사가 이만큼 달라져야 그 돌을 까닭으로 든다
const NEAR = 2;       // 참고도에 놓은 돌에서 2줄 안에 있어야 그 수순 때문에 바뀌었다고 말한다
const SETTLED = 0.85; // 이만큼 한쪽 땅이면 이미 주인이 정해진 자리다
const DEAD = 0.7;     // 돌이 놓인 자리가 이만큼 상대 땅이면 잡힌 돌이다
const ASIDE = 3;      // 좋은 수순이 악수를 둔 곳에서 3줄보다 멀면, 그 수순은 그곳을 건드리지 않은 것이다

const everyPoint = Array.from({ length: SIZE * SIZE }, (_, i) => ({ x: i % SIZE, y: Math.floor(i / SIZE) }));
const idOf = ({ x, y }) => y * SIZE + x;
const sum = (numbers) => numbers.reduce((total, number) => total + number, 0);
const average = (numbers) => sum(numbers) / numbers.length;

// 바둑판을 아홉 곳으로 나누어 부르는 이름
export function zoneOf(points) {
  const part = (axis) => {
    const middle = average(points.map((point) => point[axis]));
    return middle < 5.5 ? 0 : middle > 12.5 ? 2 : 1;
  };
  return [
    ["좌상귀", "상변", "우상귀"],
    ["좌변", "중앙", "우변"],
    ["좌하귀", "하변", "우하귀"],
  ][part("y")][part("x")];
}

// 앞뒤 국면(before, after)과 참고도(study. variation.js의 makeStudy)를 살펴본다. "나"는 그 수를 둔 사람이다.
// owners  위의 설명. 없으면 null
// 돌려주는 것. 저마다 좋은 쪽 그림에서 내가 두는 첫 수(악수면 1, 좋은 수면 그 수)와, 나쁜 쪽 그림에서 상대가 받는 수를 본다
//   taken    { better, worse }  내 첫 수가 바로 따내는 돌들 | 상대가 받으면서 바로 따내는 돌들
//   rescue   단수에 몰려 있어서 내 첫 수로 살릴 수 있는데, 나쁜 쪽에서는 바로 따먹히는 내 돌들
//   shared   나쁜 쪽에서 상대가 받는 자리가 내가 둘 자리와 같으면 true. 서로 먼저 두고 싶은 급한 자리다
//   same     어느 쪽이든 상대가 받는 자리가 같으면 true
//   wasted   악수를 둔 곳이 이미 정해져 있었으면 "mine"(내 땅) | "theirs"(상대 땅) | "dead"(이미 잡힌 돌을 움직였다)
//            그렇지 않거나 모르면 null
//   areas    두 참고도에서 주인이 달라지는 곳들. 많이 달라지는 곳부터. findAreas의 설명. owners가 없으면 null
export function findReasons({ before, after, study, owners }) {
  // 두 그림을 모두 그 수를 두기 전 국면에서 시작하게 맞춘다
  const whole = (name) => {
    const { moves, positions } = study[name];
    return name === study.played ? { moves: [after.lastMove, ...moves], positions: [before, ...positions] } : { moves, positions };
  };
  const [better, worse] = [whole("better"), whole("worse")];
  const isSame = (a, b) => Boolean(a && b && !a.pass && !b.pass && distance(a, b) === 0);
  const taken = { better: findTaken(...better.positions), worse: findTaken(...worse.positions.slice(1)) };
  return {
    taken,
    rescue: findRescue(before, better.positions[1], taken.worse),
    shared: isSame(better.moves[0], worse.moves[1]),
    same: isSame(better.moves[1], worse.moves[1]),
    wasted: owners && study.kind === "bad" ? findWasted(before, after, study, owners) : null,
    areas: owners && findAreas(before, after, study, worse.moves[1], owners),
  };
}

// start에서 한 수를 두어 next가 되면서 따낸 돌들
function findTaken(start, next) {
  if (!next) return [];
  return everyPoint.filter(({ x, y }) => start.board[y][x] !== EMPTY && next.board[y][x] === EMPTY);
}

// 나쁜 쪽에서 따먹힌 돌들(taken) 가운데, 원래 단수였는데 saved에서는 달아난 돌들
function findRescue(before, saved, taken) {
  if (!saved) return [];
  const libertiesOf = ({ board }, { x, y }) => findGroup(board, x, y).liberties.length;
  return taken.filter((stone) => before.board[stone.y][stone.x] !== EMPTY
    && libertiesOf(before, stone) === 1 && libertiesOf(saved, stone) > 1);
}

// 이어진 돌들을 모두 찾는다
function findChains(board) {
  const seen = new Set();
  const chains = [];
  for (const point of everyPoint) {
    if (board[point.y][point.x] === EMPTY || seen.has(idOf(point))) continue;
    const { stones } = findGroup(board, point.x, point.y);
    stones.forEach((stone) => seen.add(idOf(stone)));
    chains.push({ color: board[point.y][point.x], stones });
  }
  return chains;
}

function findWasted(before, after, { better }, owners) {
  const bad = after.lastMove;
  // 좋은 수순이 그 둘레에 두었다면 그 덕분에 정해진 것일 수 있다
  if (bad.pass || better.moves.some((move) => distance(move, bad) <= ASIDE)) return null;
  const side = bad.color === BLACK ? 1 : -1;
  const isDead = (stones, map) => stones.length > 0 && side * average(stones.map((stone) => map[idOf(stone)])) <= -DEAD;
  const played = findGroup(after.board, bad.x, bad.y).stones;
  const moved = played.filter((stone) => before.board[stone.y][stone.x] !== EMPTY);
  const here = side * owners.better[idOf(bad)];
  if (isDead(moved, owners.better) && isDead(played, owners.worse)) return "dead";
  if (here >= SETTLED) return "mine";
  return here <= -SETTLED && isDead(played, owners.worse) ? "theirs" : null;
}

// 두 참고도의 끝에서 주인이 달라지는 자리들을 이어진 덩어리로 묶는다. 값은 모두 내 쪽에서 본 것이다.
//   points  자리들
//   zone    그곳의 이름
//   gain    좋은 쪽에서 더 얻는 집. 음수면 나쁜 쪽이 오히려 나은 곳
//   near    { better, worse }  그 참고도에 놓은 돌과 가까운지
//   group   그 안에서 생사가 달라지는 돌들 { color, stones, zone, better, worse }. 없으면 null
//   land    { better, worse }  그 안의 빈자리가 누구 땅인지. 1이면 내 땅, -1이면 상대 땅
// answer: 나쁜 쪽에서 상대가 받는 수
function findAreas({ board: before }, { board: after, lastMove }, study, answer, owners) {
  const { color } = lastMove;
  const side = color === BLACK ? 1 : -1;
  const valueIn = (map) => (points) => (points.length > 0 ? side * average(points.map((point) => map[idOf(point)])) : 0);
  const [better, worse] = [valueIn(owners.better), valueIn(owners.worse)];
  const change = (points) => better(points) - worse(points);
  const chains = findChains(before).filter(({ stones: [{ x, y }] }) => after[y][x] !== EMPTY); // 그 수로 따낸 돌은 뺀다
  const isNear = (points, moves) => moves.some((move) => points.some((point) => distance(point, move) <= NEAR));

  // 그 수 다음의 그림에서는 그 수와 가까운 곳도 그 수 때문에 바뀐 것이다.
  // 다만 악수에서는 상대가 어떻게 벌하는지를 말하므로, 벌하는 수순과 가까운 곳만 든다
  const placed = (name) => [...study[name].moves, ...(name === study.played && study.kind !== "bad" ? [lastMove] : [])].filter((move) => !move.pass);

  // 두 그림에 모두 나오는 수가 있으면, 그 둘레가 달라 보여도 그다음을 어디까지 보여 주었는지의 차이일 뿐이다.
  // 그럴 때는 그 수와, 한쪽 그림에만 나오는 첫 수들 가까이에서 달라진 곳만 다룬다
  const isIn = ({ moves }, move) => moves.some((other) => other.color === move.color && distance(other, move) === 0);
  const elsewhere = study[study.played === "better" ? "worse" : "better"];
  const starts = [lastMove, elsewhere.moves[0], answer].filter(Boolean);
  const causes = starts.filter((move) => !isIn(study.better, move) || !isIn(study.worse, move));
  const isCaused = (points) => causes.length === starts.length || isNear(points, causes);

  const seen = new Set();
  const areas = [];
  for (const start of everyPoint) {
    if (seen.has(idOf(start)) || Math.abs(change([start])) < CHANGED) continue;
    const sign = Math.sign(change([start]));
    const points = [start];
    seen.add(idOf(start));
    for (const here of points) {
      for (const next of everyPoint) {
        if (distance(here, next) > 1 || seen.has(idOf(next)) || change([next]) * sign < CHANGED) continue;
        seen.add(idOf(next));
        points.push(next);
      }
    }
    const gain = change(points) * points.length;
    if (Math.abs(gain) < AREA || !isCaused(points)) continue;

    const inside = new Set(points.map(idOf));
    const turned = [color, opponent(color)].map((owner) => {
      const all = chains.filter((chain) => chain.color === owner && chain.stones.some((stone) => inside.has(idOf(stone)))
        && change(chain.stones) * sign >= TURNED);
      // 한쪽에서는 살고 한쪽에서는 잡히는 돌이 있으면 그 돌만 센다. 조금 위태로워진 돌까지 잡힌다고 말하지 않게 한다
      const flipped = all.filter((chain) => better(chain.stones) * sign >= OWNED && worse(chain.stones) * sign <= -OWNED);
      const stones = (flipped.length > 0 ? flipped : all).flatMap((chain) => chain.stones);
      const weight = stones.length * Math.abs(change(stones));
      return { weight, stones, color: owner };
    });
    const [most] = turned.toSorted((a, b) => b.weight - a.weight);
    const empty = points.filter(({ x, y }) => before[y][x] === EMPTY);
    areas.push({
      points,
      zone: zoneOf(points),
      gain,
      near: { better: isNear(points, placed("better")), worse: isNear(points, placed("worse")) },
      group: most.weight > 0
        ? { color: most.color, stones: most.stones, zone: zoneOf(most.stones), better: better(most.stones), worse: worse(most.stones) }
        : null,
      land: { better: better(empty), worse: worse(empty) },
    });
  }
  return areas.sort((a, b) => Math.abs(b.gain) - Math.abs(a.gain));
}

// 참고도의 끝에서 바둑판에 표시할 자리들 [{ x, y, color }]. areas 안에서 누구 땅인지 뚜렷한 곳만, color는 그 주인
// 제 땅에 살아 있는 돌은 보면 알 수 있고, 번호가 있는 돌은 번호가 가려지므로 뺀다
export function markLand({ moves, positions }, owners, areas) {
  const { board } = positions.at(-1);
  const marks = areas
    .flatMap(({ points }) => points)
    .filter((point) => Math.abs(owners[idOf(point)]) >= OWNED)
    .map((point) => ({ ...point, color: owners[idOf(point)] > 0 ? BLACK : WHITE }))
    .filter((point) => board[point.y][point.x] !== point.color
      && (board[point.y][point.x] === EMPTY || moves.every((move) => distance(move, point) > 0)));
  return marks.length >= AREA ? marks : []; // 한두 개만 덩그러니 있으면 무슨 뜻인지 알기 어렵다
}
