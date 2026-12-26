// 참고도 아래에 적을 설명을 만든다. 엔진과 규칙으로 계산한 사실만 문장에 끼워 넣는다.
// 알 수 없는 것은 지어내지 않고, 또렷한 까닭이 없으면 그렇다고 말한다. 계산만 한다.

import { BLACK, opponent } from "./rules.js";
import { distance } from "./variation.js";

const CLOSE = 2;      // 실전의 수와 좋은 수가 이만큼 가까우면 "가까운 자리"
const AWAY = 6;       // 이만큼 멀면 "다른 곳이 더 급했다"
const PART = 0.4;     // 손해의 40%는 설명해야 까닭으로 든다
const OWNED = 0.4;    // 빈자리가 이만큼 한쪽 것이면 그쪽 집이라고 말한다
const ALIVE = 0.6;    // 돌이 놓인 자리가 이만큼 제 편이면 살았다고 말한다
const CAPTURED = 0.4; // 이만큼 상대편이면 잡혔다고 말한다. 그 사이는 위태로운 돌이다
const EVEN = 0.5;     // 이보다 적게 앞서면 팽팽하다고 말한다

const nameOf = (color) => (color === BLACK ? "흑" : "백");
const subject = (zone) => `${zone}${zone.endsWith("귀") ? "가" : "이"}`; // 우하귀가, 하변이
const points = (lead) => `${Math.abs(lead).toFixed(1)}집`;

// 돌을 세는 말. 한 점, 두 점, 석 점, 넉 점
export function countText(count) {
  if (count === 3) return "석 점";
  if (count === 4) return "넉 점";
  if (count === 20) return "스무 점";
  if (count > 20) return `${count}점`;
  const units = ["", "한", "두", "세", "네", "다섯", "여섯", "일곱", "여덟", "아홉"];
  return `${count >= 10 ? "열" : ""}${units[count % 10]} 점`;
}

// item      judge.js의 판정
// study     variation.js의 makeStudy
// reasons   reasons.js의 findReasons
// leads     { before, after }  악수를 두기 전과 둔 뒤에 흑이 앞선 집
// next      실전에서 다음에 둔 수의 판정. 없으면 null
// missed    다음 수의 손해가 몇 집 이상이면 상대도 기회를 놓쳤다고 말할지
// waiting   분석을 끝내지 않아서 아직 까닭을 찾아보지 못했으면 true
// 돌려주는 것: { better, worse }. 저마다
//   text    설명
//   stones  설명에서 △라고 부른 돌들 [{ x, y }]
//   areas   설명에서 말한 곳들. reasons.areas 가운데서 고른 것
//   point   설명 가운데 결론. 형세가 어떻게 되는지 말하는 문장. 없으면 null
export function explain({ item, study, reasons, leads, next, missed, waiting }) {
  const { color } = item.move;
  const me = nameOf(color);
  const foe = nameOf(opponent(color));
  const side = color === BLACK ? 1 : -1;
  const better = findFact(item, reasons, "better");
  const worse = findFact(item, reasons, "worse");
  const cost = better && findCost(item, reasons, better);
  const [best] = study.better.moves;
  const [answer] = study.worse.moves;
  const notes = [
    !item.checked && "빠르게 읽고 찾은 수순이라 틀릴 수도 있어요.",
    waiting && "분석을 마치면 까닭도 찾아볼 수 있어요.",
  ];
  const say = (fact, point, sentences) => ({
    point,
    text: [...sentences, ...notes].filter(Boolean).join(" "),
    stones: fact?.stones ?? [],
    areas: fact?.area ? [fact.area] : [],
  });
  const instead = insteadText(side * leads.before, me);
  const change = changeText(side * leads.before, side * leads.after, me, foe);
  const lessons = {
    better: say(better, instead, [
      adviceText(item.move, best, me),
      better ? betterText(better, me, foe) : best && hintText(worse, reasons, me, foe),
      cost && `대신 ${cost.zone}에서는 ${foe}도 얻는 것이 있어요.`,
      instead,
    ]),
    worse: say(worse, change, [
      answer ? worseText(worse, me, foe) : `${foe}이 따로 받지 않아도 손해예요.`,
      wastedText(reasons.wasted, me, foe),
      reasons.shared && `1은 ${me}이 먼저 두었어야 할 자리예요.`,
      nextText(next, answer, foe, missed),
      change,
    ]),
  };
  if (cost) lessons.better.areas.push(cost);
  return lessons;
}

// ───────── 까닭 고르기 ─────────

// 그 참고도(name)에서 말할 까닭 하나. 없으면 null
//   { kind: "rescue" | "taken", stones, area }                       1로 살리는 내 돌 | 1로 바로 따내는 돌
//   { kind: "mine" | "theirs", stones, zone, better, worse, area }   생사가 달라지는 내 돌 | 상대 돌
//   { kind: "land", zone, better, worse, area }                      주인이 달라지는 집
function findFact(item, { rescue, taken, areas }, name) {
  const change = findChange(item, areas ?? [], name);
  if (name === "better" && rescue.length > 0) return { kind: "rescue", stones: rescue, area: change?.area };
  // 한 점을 따내는 것은 더 큰 까닭이 없을 때만 말한다
  if (taken[name].length > (change ? 1 : 0)) return { kind: "taken", stones: taken[name], area: change?.area };
  return change;
}

// 두 그림에서 가장 크게 달라지는 것. 그 참고도에 놓은 돌과 가까운 곳에서만 찾는다
function findChange(item, areas, name) {
  for (const area of areas) {
    const { gain, near, group, land, zone } = area;
    if (gain < item.loss * PART || !near[name]) continue;
    if (group?.stones.length >= 2) return { ...group, kind: group.color === item.move.color ? "mine" : "theirs", area };
    if (land.better >= OWNED || land.worse <= -OWNED) return { ...land, kind: "land", zone, area };
  }
  return null;
}

// 좋은 수순에서 상대가 얻는 곳. 손해만큼은 되어야 말한다
function findCost(item, { areas }, { zone }) {
  return areas?.find((area) => area.gain <= -item.loss && area.near.better && area.zone !== zone);
}

// 바둑책처럼 돌에 △를 그리고 "흑△ 넉 점"이라고 부른다
const groupName = (name, stones) => `${name}△ ${countText(stones.length)}`;

// ───────── 더 좋은 수순 ─────────

function adviceText(bad, best, me) {
  if (!best) return "여기서는 한 수 쉬는 편이 나았어요.";
  if (bad.pass) return `${me}은 쉬지 말고 1로 두는 게 좋았어요.`;
  const far = distance(bad, best);
  if (far >= AWAY) return `${me}은 실전의 ×보다 1이 더 급했어요.`;
  return `${me}은 실전의 ×${far <= CLOSE ? "와 가까운" : " 대신"} 1로 두는 게 좋았어요.`;
}

function betterText({ kind, zone, stones, better, worse }, me, foe) {
  if (kind === "rescue") return `1은 단수에 몰린 ${groupName(me, stones)}을 살리는 수예요.`;
  if (kind === "taken") return `${groupName(foe, stones)}을 바로 따낼 수 있었어요.`;
  if (kind === "mine") {
    const group = `${zone} ${groupName(me, stones)}`;
    if (better < ALIVE) return `${group}이 쉽게 잡히지 않아요.`;
    return worse <= -CAPTURED ? `${group}을 살릴 수 있었어요.` : `${group}이 안전해요.`;
  }
  if (kind === "theirs") {
    const group = `${zone} ${groupName(foe, stones)}`;
    return better >= CAPTURED ? `${group}을 잡을 수 있었어요.` : `${group}을 위태롭게 만들 수 있었어요.`;
  }
  return better >= OWNED ? `${subject(zone)} ${me}집이 돼요.` : `${subject(zone)} ${foe}집이 되는 것을 막아요.`;
}

// 좋은 수순만 보아서는 까닭이 또렷하지 않을 때 하는 말
function hintText(worse, { shared, same, wasted, areas }, me, foe) {
  if (wasted === "dead") return "이미 잡힌 돌은 그대로 두고 큰 곳에 먼저 두는 게 좋아요.";
  if (wasted) return `이미 ${wasted === "mine" ? me : foe}집인 곳보다 아직 정해지지 않은 곳이 먼저예요.`;
  if (shared) return "흑도 백도 먼저 두고 싶은 급한 자리예요.";
  if (same) return `×에 두든 1에 두든 ${foe}의 다음 수는 2로 같아요. 그렇다면 더 큰 1이 먼저예요.`;
  if (worse || !areas) return null; // 까닭은 다른 그림에서 말하거나, 아직 견주어 보지 않았다
  return "한 곳을 짚어 말하기는 어려워요. 수순을 넘기며 두 그림을 견주어 보세요.";
}

// lead: 이렇게 두었을 때 앞서는 집. 음수면 뒤진다
function insteadText(lead, me) {
  if (Math.abs(lead) < EVEN) return "이렇게 두었으면 팽팽한 형세였어요.";
  return lead > 0 ? `이렇게 두었으면 ${me}이 ${points(lead)} 앞섰어요.` : `이렇게 두었으면 뒤진 차이가 ${points(lead)}에 그쳤어요.`;
}

// ───────── 악수가 나쁜 까닭 ─────────

function worseText(fact, me, foe) {
  if (!fact) return `${foe}은 1로 두는 게 가장 좋아요.`;
  if (fact.kind === "taken") return `${foe}이 1로 ${groupName(me, fact.stones)}을 바로 따내요.`;
  return `${foe}이 1로 두면 ${resultText(fact, me, foe)}`;
}

function resultText({ kind, zone, stones, better, worse }, me, foe) {
  if (kind === "mine") return `${zone} ${groupName(me, stones)}이 ${worse <= -CAPTURED ? "잡혀요" : "위태로워져요"}.`;
  if (kind === "theirs") {
    const group = `${zone} ${groupName(foe, stones)}이`;
    if (worse > -ALIVE) return `${group} 쉽게 잡히지 않아요.`;
    return `${group} ${better >= CAPTURED ? "살아요" : "안전해져요"}.`;
  }
  if (worse <= -OWNED) return `${subject(zone)} ${foe}집이 돼요.`;
  return `${zone}의 ${me}집이 ${worse >= OWNED / 2 ? "줄어요" : "깨져요"}.`;
}

function wastedText(wasted, me, foe) {
  if (!wasted) return null;
  if (wasted === "dead") return `실전의 수는 이미 잡힌 ${me}돌을 움직여서 얻은 것이 없어요.`;
  return `실전의 수는 이미 ${wasted === "mine" ? me : foe}집인 곳에 두어서 얻은 것이 거의 없어요.`;
}

// 실전에서 상대가 그 자리를 찾았는지
function nextText(next, answer, foe, missed) {
  if (!next || !answer) return null;
  if (!next.move.pass && distance(next.move, answer) === 0) return `실전에서도 ${foe}이 1 자리에 두었어요.`;
  return next.loss >= missed ? `실전에서는 ${foe}도 이 자리를 놓쳤어요.` : null;
}

// before, after: 악수를 두기 전과 둔 뒤에 앞선 집. 음수면 뒤졌다
function changeText(before, after, me, foe) {
  if (after >= EVEN) return `${me}이 앞서던 차이가 ${points(before)}에서 ${points(after)}으로 줄어요.`;
  if (before >= EVEN) return after > -EVEN ? `${me}이 ${points(before)} 앞서던 판이 팽팽해져요.` : `형세가 뒤집혀서 이제 ${foe}이 ${points(after)} 앞서요.`;
  if (before > -EVEN) return after > -EVEN ? null : `팽팽하던 판에서 ${foe}이 ${points(after)} 앞서게 돼요.`;
  return `${me}이 뒤진 차이가 ${points(before)}에서 ${points(after)}으로 벌어져요.`;
}
