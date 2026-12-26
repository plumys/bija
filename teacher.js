// 참고도 아래에 적을 설명을 만든다. 엔진과 규칙으로 계산한 사실만 문장에 끼워 넣는다.
// 알 수 없는 것은 지어내지 않고, 또렷한 까닭이 없으면 그렇다고 말한다. 계산만 한다.

import { BLACK, opponent } from "./rules.js";
import { distance } from "./variation.js";

const CLOSE = 2;      // 둔 수와 좋은 수가 이만큼 가까우면 "가까운 자리"
const AWAY = 6;       // 이만큼 멀면 "다른 곳이 더 급했다"
const PART = 0.4;     // 손해나 이득의 40%는 설명해야 까닭으로 든다
const OWNED = 0.4;    // 빈자리가 이만큼 한쪽 것이면 그쪽 집이라고 말한다
const ALIVE = 0.6;    // 돌이 놓인 자리가 이만큼 제 편이면 살았다고 말한다
const CAPTURED = 0.4; // 이만큼 상대편이면 잡혔다고 말한다. 그 사이는 위태로운 돌이다
const EVEN = 0.5;     // 이보다 적게 앞서면 팽팽하다고 말한다. 두 수의 차이가 이보다 적으면 거의 같다고 말한다
const RARE = 0.1;     // 엔진이 첫눈에 떠올린 정도가 이보다 작으면 찾기 어려운 수다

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
// shapes    { played, better }  둔 수와, 좋은 쪽 그림의 첫 수가 어떤 수인지. shape.js의 shapeOf
// leads     { before, after, other }  그 수를 두기 전, 둔 뒤, 견주어 본 다른 곳에 두었을 때 흑이 앞선 집
// next      실전에서 다음에 둔 수의 판정. 없으면 null
// missed    다음 수의 손해가 몇 집 이상이면 상대도 기회를 놓쳤다고 말할지
// asked     질문하기에서 물어본 수면 true. 지나간 일이 아니므로 "두는 게 좋았어요" 대신 "좋아요"라고 말한다
// waiting   분석을 끝내지 않아서 아직 까닭을 찾아보지 못했으면 true
// 돌려주는 것: { better, worse }. 저마다
//   title   그림의 이름
//   text    설명
//   point   설명 가운데 결론. 형세가 어떻게 되는지 말하는 문장. 없으면 null
//   stones  설명에서 △라고 부른 돌들 [{ x, y, color }]
//   areas   설명에서 말한 곳들. reasons.areas 가운데서 고른 것
export function explain(facts) {
  const { item, study, leads } = facts;
  const { color } = item.move;
  const side = color === BLACK ? 1 : -1;
  const words = {
    ...facts,
    me: nameOf(color),
    foe: nameOf(opponent(color)),
    lead: { before: side * leads.before, after: side * leads.after, other: side * leads.other }, // 내가 앞선 집
    tense: (past, now) => (facts.asked ? now : past),
    first: study.better.moves[0],
  };
  const notes = [
    !item.checked && "빠르게 읽고 찾은 수순이라 틀릴 수도 있어요.",
    facts.waiting && "분석을 마치면 까닭도 찾아볼 수 있어요.",
  ];
  const lessons = { bad: teachBad, good: teachGood, fine: teachFine }[study.kind](words);
  for (const name in lessons) {
    const { title, facts: told, point, sentences } = lessons[name];
    lessons[name] = {
      title,
      point,
      text: [...sentences, ...notes].filter(Boolean).join(" "),
      stones: (told[0]?.stones ?? []).map(({ x, y }) => ({ x, y, color: told[0].color })),
      areas: told.map((fact) => fact?.area).filter(Boolean),
    };
  }
  return lessons;
}

// ───────── 까닭 고르기 ─────────

// 그 참고도(name)에서 말할 까닭 하나. 없으면 null. least집 넘게 달라져야 까닭으로 본다
//   { kind: "rescue" | "taken", color, stones, area }                    단수에서 살아나는 내 돌 | 바로 따내는 돌
//   { kind: "mine" | "theirs", color, stones, zone, here, there, area }  생사가 달라지는 내 돌 | 상대 돌
//   { kind: "land", zone, here, there, area }                            주인이 달라지는 집
// here는 이 그림에서, there는 다른 그림에서 누구 것인지. 1이면 내 것, -1이면 상대 것
function findFact({ item, reasons, reasons: { rescue, taken } }, name, least) {
  const { color } = item.move;
  const change = findChange(item, reasons, name, least, 1);
  if (name === "better" && rescue.length > 0) return { kind: "rescue", color, stones: rescue, area: change?.area };
  // 한 점을 따내는 것은 더 큰 까닭이 없을 때만 말한다
  if (taken[name].length <= (change ? 1 : 0)) return change;
  return { kind: "taken", color: name === "better" ? opponent(color) : color, stones: taken[name], area: change?.area };
}

// 두 그림에서 가장 크게 달라지는 것. 그 참고도에 놓은 돌과 가까운 곳에서만 찾는다.
// sign이 1이면 better가 나은 곳에서, -1이면 worse가 나은 곳에서 찾는다
function findChange(item, { areas }, name, least, sign) {
  const other = name === "better" ? "worse" : "better";
  for (const area of areas ?? []) {
    const { gain, near, group, land, zone } = area;
    if (gain * sign < least || !near[name]) continue;
    if (group?.stones.length >= 2) {
      const { color, stones } = group;
      return { kind: color === item.move.color ? "mine" : "theirs", color, stones, zone: group.zone, here: group[name], there: group[other], area };
    }
    if (land.better * sign >= OWNED || land.worse * sign <= -OWNED) return { kind: "land", zone, here: land[name], there: land[other], area };
  }
  return null;
}

// 좋은 쪽 그림에서도 상대가 얻는 곳. least집은 되어야 말한다
function findCost({ reasons: { areas } }, { zone }, least) {
  return areas?.find((area) => area.gain <= -least && area.near.better && area.zone !== zone);
}

// 바둑책처럼 돌에 △를 그리고 "흑△ 넉 점"이라고 부른다
const groupName = (name, stones) => `${name}△ ${countText(stones.length)}`;

// 이 그림이 나에게 나은 까닭. tense는 explain의 설명
function gainText({ kind, zone, stones, here, there }, { me, foe, tense }) {
  if (kind === "rescue") return `1은 단수에 몰린 ${groupName(me, stones)}을 살리는 수예요.`;
  if (kind === "taken") return `${groupName(foe, stones)}을 바로 따낼 수 ${tense("있었어요", "있어요")}.`;
  if (kind === "mine") {
    const group = `${zone} ${groupName(me, stones)}`;
    if (here < ALIVE) return `${group}이 쉽게 잡히지 않아요.`;
    return there <= -CAPTURED ? `${group}을 살릴 수 ${tense("있었어요", "있어요")}.` : `${group}이 안전해요.`;
  }
  if (kind === "theirs") {
    const group = `${zone} ${groupName(foe, stones)}`;
    return here >= CAPTURED ? `${group}을 잡을 수 ${tense("있었어요", "있어요")}.` : `${group}을 위태롭게 만들 수 ${tense("있었어요", "있어요")}.`;
  }
  return here >= OWNED ? `${subject(zone)} ${me}집이 돼요.` : `${subject(zone)} ${foe}집이 되는 것을 막아요.`;
}

// 이 그림이 나에게 못한 까닭. number는 상대가 받는 수의 번호
function harmText(fact, number, { me, foe }) {
  if (fact.kind === "taken") return `${foe}이 ${number}로 ${groupName(me, fact.stones)}을 바로 따내요.`;
  const { kind, zone, stones, here, there } = fact;
  const result = () => {
    if (kind === "mine") return `${zone} ${groupName(me, stones)}이 ${here <= -CAPTURED ? "잡혀요" : "위태로워져요"}.`;
    if (kind === "theirs") {
      const group = `${zone} ${groupName(foe, stones)}이`;
      if (here > -ALIVE) return `${group} 쉽게 잡히지 않아요.`;
      return `${group} ${there >= CAPTURED ? "살아요" : "안전해져요"}.`;
    }
    if (here <= -OWNED) return `${subject(zone)} ${foe}집이 돼요.`;
    return `${zone}의 ${me}집이 ${here >= OWNED / 2 ? "줄어요" : "깨져요"}.`;
  };
  return `${foe}이 ${number}로 두면 ${result()}`;
}

// 돌의 모양만 보고 아는 것. 말할 것이 없으면 null
function shapeText(shape, foe) {
  if (!shape) return null;
  const count = shape.stones && countText(shape.stones.length);
  return {
    capture: `${foe}돌 ${count}을 따내는 수예요.`,
    atari: `${foe}돌 ${count}을 단수로 모는 수예요.`,
    save: `단수에 몰린 돌 ${count}을 살리는 수예요.`,
    connect: "떨어져 있던 돌을 잇는 수예요.",
    cut: `${foe}돌이 이어지지 못하게 끊는 수예요.`,
    corner: "빈 귀를 먼저 차지하는 큰 자리예요.",
    enclose: "귀를 굳혀서 집을 지키는 자리예요.",
    approach: `${foe}의 귀에 걸치는 자리예요.`,
    invade: `${foe}의 귀에 3·3으로 파고드는 수예요.`,
    wide: "아직 비어 있는 넓은 곳이에요.",
  }[shape.kind] ?? null;
}

const UNCLEAR = "한 곳을 짚어 말하기는 어려워요. 수순을 넘기며 두 그림을 견주어 보세요.";

// ───────── 악수 ─────────

function teachBad(words) {
  const { item, study, reasons, shapes, me, foe, lead, tense, first } = words;
  const better = findFact(words, "better", item.loss * PART);
  const worse = findFact(words, "worse", item.loss * PART);
  const cost = better && findCost(words, better, item.loss);
  const [answer] = study.worse.moves;
  const instead = insteadText(lead.before, words);
  const change = changeText(lead.before, lead.after, words);
  return {
    better: {
      title: "더 좋은 수순",
      facts: [better, cost && { area: cost }],
      point: instead,
      sentences: [
        adviceText(item.move, first, words),
        better ? gainText(better, words) : first && hintText(worse, words),
        cost && `대신 ${cost.zone}에서는 ${foe}도 얻는 것이 있어요.`,
        instead,
      ],
    },
    worse: {
      title: item.grade === "slip" ? "아쉬운 까닭" : "악수가 나쁜 까닭",
      facts: [worse],
      point: change,
      sentences: [
        !answer ? `${foe}이 따로 받지 않아도 손해예요.` : worse ? harmText(worse, 1, words) : `${foe}은 1로 두는 게 가장 좋아요.`,
        wastedText(words),
        reasons.shared && `1은 ${me}이 먼저 ${tense("두었어야", "두어야")} 할 자리예요.`,
        !worse && !reasons.wasted && placeText(shapes.played),
        nextText(answer, words),
        change,
      ],
    },
  };
}

function adviceText(bad, best, { me, tense }) {
  if (!best) return `여기서는 한 수 쉬는 편이 ${tense("나았어요", "나아요")}.`;
  if (bad.pass) return `${me}은 쉬지 말고 1로 두는 게 ${tense("좋았어요", "좋아요")}.`;
  const far = distance(bad, best);
  if (far >= AWAY) return `${me}은 ${tense("실전의 ×보다 1이 더 급했어요", "×보다 1이 더 급해요")}.`;
  return `${me}은 ${tense("실전의 ", "")}×${far <= CLOSE ? "와 가까운" : " 대신"} 1로 두는 게 ${tense("좋았어요", "좋아요")}.`;
}

// 좋은 수순만 보아서는 까닭이 또렷하지 않을 때 하는 말
function hintText(worse, { reasons: { shared, same, wasted, areas }, shapes, me, foe }) {
  if (wasted === "dead") return "이미 잡힌 돌은 그대로 두고 큰 곳에 먼저 두는 게 좋아요.";
  if (wasted) return `이미 ${wasted === "mine" ? me : foe}집인 곳보다 아직 정해지지 않은 곳이 먼저예요.`;
  if (shared) return "흑도 백도 먼저 두고 싶은 급한 자리예요.";
  if (same) return `×에 두든 1에 두든 ${foe}의 다음 수는 2로 같아요. 그렇다면 더 큰 1이 먼저예요.`;
  const shape = shapeText(shapes.better, foe);
  if (shape) return `1은 ${shape}`;
  if (worse || !areas) return null; // 까닭은 다른 그림에서 말하거나, 아직 견주어 보지 않았다
  return UNCLEAR;
}

// lead: 이렇게 두었을 때 앞서는 집. 음수면 뒤진다
function insteadText(lead, { me, tense }) {
  const start = `이렇게 ${tense("두었으면", "두면")}`;
  if (Math.abs(lead) < EVEN) return `${start} ${tense("팽팽한 형세였어요", "팽팽해요")}.`;
  return lead > 0
    ? `${start} ${me}이 ${points(lead)} ${tense("앞섰어요", "앞서요")}.`
    : `${start} 뒤진 차이가 ${points(lead)}에 ${tense("그쳤어요", "그쳐요")}.`;
}

function wastedText({ reasons: { wasted }, me, foe, tense }) {
  if (!wasted) return null;
  const start = tense("실전의 수는", "이 수는");
  if (wasted === "dead") return `${start} 이미 잡힌 ${me}돌을 움직여서 얻은 것이 없어요.`;
  return `${start} 이미 ${wasted === "mine" ? me : foe}집인 곳에 두어서 얻은 것이 거의 없어요.`;
}

// 초반에 집을 만들기 어려운 곳에 두었으면 알려 준다
function placeText(shape) {
  if (shape?.kind === "edge") return "판이 비어 있을 때 가장자리에 붙여 두면 집을 넓게 만들기 어려워요.";
  if (shape?.kind === "center") return "초반에는 귀와 변이 집을 만들기 쉽고, 가운데는 어려워요.";
  return null;
}

// 실전에서 상대가 그 자리를 찾았는지
function nextText(answer, { next, foe, missed }) {
  if (!next || !answer) return null;
  if (!next.move.pass && distance(next.move, answer) === 0) return `실전에서도 ${foe}이 1 자리에 두었어요.`;
  return next.loss >= missed ? `실전에서는 ${foe}도 이 자리를 놓쳤어요.` : null;
}

// 앞서던 집이 before에서 after로 줄면 형세가 어떻게 바뀌는지. 음수면 뒤진 것이다
function changeText(before, after, { me, foe }) {
  if (after >= EVEN) return `${me}이 앞서던 차이가 ${points(before)}에서 ${points(after)}으로 줄어요.`;
  if (before >= EVEN) return after > -EVEN ? `${me}이 ${points(before)} 앞서던 판이 팽팽해져요.` : `형세가 뒤집혀서 이제 ${foe}이 ${points(after)} 앞서요.`;
  if (before > -EVEN) return after > -EVEN ? null : `팽팽하던 판에서 ${foe}이 ${points(after)} 앞서게 돼요.`;
  return `${me}이 뒤진 차이가 ${points(before)}에서 ${points(after)}으로 벌어져요.`;
}

// ───────── 좋은 수 ─────────

function teachGood(words) {
  const { item, study, reasons, shapes, me, foe, lead, tense } = words;
  const better = findFact(words, "better", item.gain * PART);
  const worse = findFact(words, "worse", item.gain * PART);
  const [reply] = study.better.moves;
  const [, answer] = study.worse.moves;
  const keep = keepText(lead.after, words);
  const change = changeText(lead.after, lead.other, words);
  const shape = shapeText(shapes.played, foe);
  return {
    better: {
      title: "좋은 까닭",
      facts: [better],
      point: keep,
      sentences: [
        item.prior < RARE ? "첫눈에 떠올리기 어려운 자리를 잘 찾았어요." : `${tense("꼭 두어야 할 자리를 놓치지 않았어요", "지금 꼭 두어야 할 자리예요")}.`,
        better ? praiseText(better, words) : reasons.shared ? `${foe}도 먼저 두고 싶어 하는 급한 자리예요.` : shape,
        !better && !reasons.shared && !shape && !worse && reasons.areas && UNCLEAR,
        reply && distance(reply, item.move) >= AWAY && `${foe}은 여기에 더 두지 않고 1로 손을 돌려요.`,
        keep,
      ],
    },
    worse: {
      title: "다른 곳에 두면",
      facts: [worse],
      point: change,
      sentences: [
        "○ 말고 가장 나은 자리는 1이에요.",
        worse && answer ? `하지만 ${harmText(worse, 2, words)}` : reasons.shared && `하지만 ${foe}이 2로 ○ 자리를 차지해요.`,
        change,
      ],
    },
  };
}

// 좋은 수가 해낸 일
function praiseText({ kind, zone, stones, here, there }, { me, foe }) {
  if (kind === "rescue") return `단수에 몰린 ${groupName(me, stones)}을 살리는 수예요.`;
  if (kind === "taken") return `${groupName(foe, stones)}을 바로 따내는 수예요.`;
  if (kind === "mine") {
    const group = `${zone} ${groupName(me, stones)}이`;
    if (here < ALIVE) return `${group} 쉽게 잡히지 않아요.`;
    return `${group} ${there <= -CAPTURED ? "살아요" : "안전해져요"}.`;
  }
  if (kind === "theirs") {
    const group = `${zone} ${groupName(foe, stones)}`;
    return here >= CAPTURED ? `${group}을 잡아요.` : `${group}이 위태로워져요.`;
  }
  return here >= OWNED ? `${subject(zone)} ${me}집이 돼요.` : `${subject(zone)} ${foe}집이 되는 것을 막아요.`;
}

function keepText(lead, { me }) {
  if (Math.abs(lead) < EVEN) return "덕분에 팽팽한 형세가 이어져요.";
  return lead > 0 ? `덕분에 ${me}이 ${points(lead)} 앞선 형세를 지켜요.` : `덕분에 뒤진 차이가 ${points(lead)}에서 더 벌어지지 않아요.`;
}

// ───────── 좋지도 나쁘지도 않은 수. 질문하기에서만 나온다 ─────────

function teachFine(words) {
  const { item, study, reasons, shapes, me, foe, lead } = words;
  const played = findChange(item, reasons, "worse", 0, -1);
  const other = findChange(item, reasons, "better", 0, 1);
  const [reply] = study.worse.moves;
  // 엔진의 추천과 견줄 때는 판정에서 말한 손해를, 추천한 수를 물었을 때는 다음으로 좋은 자리와의 차이를 말한다
  const gap = item.best ? lead.after - lead.other : item.loss;
  const now = Math.abs(lead.after) < EVEN ? "이렇게 두면 팽팽해요." : `이렇게 두면 ${lead.after > 0 ? me : foe}이 ${points(lead.after)} 앞서요.`;
  const difference = gap < EVEN ? "두 수의 차이는 거의 없어요. 마음에 드는 쪽에 두어도 돼요."
    : item.best ? `물어본 자리가 ${points(gap)} 더 나아요.` : `두 수의 차이는 ${points(gap)}이에요.`;
  return {
    worse: {
      title: "이 수 다음",
      facts: [played],
      point: now,
      sentences: [
        item.best ? "엔진이 첫 번째로 추천하는 자리예요." : item.loss < EVEN ? "가장 좋은 수와 거의 같은 좋은 자리예요." : `가장 좋은 수보다 ${points(item.loss)} 작지만 둘 만한 수예요.`,
        played ? praiseText(played, words) : shapeText(shapes.played, foe),
        reply && !item.move.pass && distance(reply, item.move) >= AWAY && `${foe}은 여기에 더 두지 않고 1로 손을 돌려요.`,
        now,
      ],
    },
    better: {
      title: item.best ? "다른 자리" : "엔진의 추천",
      facts: [other],
      point: difference,
      sentences: [
        item.best ? "다음으로 좋은 자리는 1이에요." : "엔진은 1을 가장 좋게 봐요.",
        other ? praiseText(other, words) : shapeText(shapes.better, foe),
        difference,
      ],
    },
  };
}
