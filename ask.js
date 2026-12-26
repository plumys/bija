// 질문하기 화면. 보던 장면에서 돌을 놓아 보고, 마지막에 놓은 수가 좋은지 나쁜지 물어본다.
// 답은 question.js가 만들고, 답의 그림은 diagram.js가 넘긴다. 바둑판에 그리는 일은 app.js가 한다.

import { describeWait, retry } from "./desk.js";
import { closeDiagram, openDiagram } from "./diagram.js";
import { quickOf } from "./judge.js";
import { MOST, answerQuestion } from "./question.js";
import { BLACK, opponent, playMove } from "./rules.js";
import { describeVerdict } from "./verdict.js";

const REMEMBER = 60; // 읽은 결과를 이만큼까지 기억한다. 무르고 다른 곳을 물으면 앞에서 읽은 것을 다시 쓴다

// 질문하기를 열었으면 아래와 같은 모양, 아니면 null
//   trail       국면들. 판을 시작할 때부터 지금까지. trail[start]까지는 보던 장면이고, 그 뒤는 여기서 놓은 돌이다
//   start
//   firstColor  판을 시작할 때 둘 차례인 색
//   rules       engine-input.js의 gameRules
//   asking      답을 찾고 있으면 { done: 읽은 국면 수 }. 아니면 null
//   answer      찾은 답. question.js의 answerQuestion. 아직 묻지 않았으면 null
let session = null;

let wish = null;             // 답을 찾느라 읽어야 할 것. reader.js의 부탁. 없으면 null
const answers = new Map();   // 읽은 결과들. 이름은 keyOf가 짓는다

// 다른 곳에서 알려 주는 것들
let settings;
let network;                 // 쓸 신경망을 알려 주는 함수
let known;                   // 분석에서 이미 깊이 읽은 국면이면 그 결과를 알려 주는 함수
let redraw;                  // 화면을 다시 그린다
let change;                  // 앞 화면이 스르르 사라지며 바뀌게 한다

export const isAsking = () => session !== null;
export const askWish = () => wish;

export function openAsk({ trail, firstColor, rules }) {
  session = { trail, start: trail.length - 1, firstColor, rules, asking: null, answer: null };
}

export function closeAsk() {
  if (!session) return;
  stopAsking();
  session = null;
}

// 하던 질문과 보던 답을 거둔다.
function stopAsking() {
  wish = null;
  session.asking = null;
  if (session.answer) closeDiagram();
  session.answer = null;
}

function nextColor() {
  const { lastMove } = session.trail.at(-1);
  return lastMove ? opponent(lastMove.color) : session.firstColor;
}

// 참고도에서 보던 자리까지의 국면들. path는 diagram.js의 설명
export function follow(trail, path) {
  return [...trail.slice(0, trail.indexOf(path[0]) + 1), ...path.slice(1)];
}

// 지금 보이는 장면에 돌을 하나 놓는다. path는 답을 보고 있으면 그 그림의 path, 아니면 null
// rules.js의 playMove가 돌려준 것을 돌려준다. 둘 수 없는 자리였으면 아무것도 바꾸지 않는다.
export function placeStone(point, path) {
  const trail = path ? follow(session.trail, path) : session.trail;
  const { lastMove } = trail.at(-1);
  const result = playMove(trail.at(-1), { ...point, color: lastMove ? opponent(lastMove.color) : session.firstColor });
  if (result.ok) {
    stopAsking();
    session.trail = [...trail, result.position];
  }
  return result;
}

// 마지막 돌을 무른다. 놓은 돌이 없으면 보던 장면의 마지막 수를 물러서, 그 수 대신 둘 곳을 물을 수 있게 한다.
export function takeBack() {
  if (session.trail.length < 2) return;
  stopAsking();
  session.trail = session.trail.slice(0, -1);
  session.start = Math.min(session.start, session.trail.length - 1);
}

// 마지막 수를 묻는다.
async function ask() {
  stopAsking();
  const mine = { done: 0 };
  session.asking = mine;
  const isMine = () => session?.asking === mine;
  const { trail, rules } = session;
  const [before, after] = trail.slice(-2);

  const read = async (position, color, deep) => {
    const visits = deep ? settings.visits : quickOf(settings.visits);
    const key = keyOf(position, color, rules, network(), visits);
    const answer = (deep && known(position)) || answers.get(key) || (await new Promise((resolve) => {
      wish = { position, color, rules, network: network(), visits, onAnswer: resolve };
      redraw();
    }));
    if (!isMine()) return null;
    wish = null;
    mine.done++;
    remember(key, answer);
    return answer;
  };

  redraw();
  const answer = await answerQuestion({ before, after, limits: settings.limits, read });
  if (!answer || !isMine()) return;
  change(() => {
    if (!isMine()) return; // 화면이 바뀌기를 기다리는 사이에 닫았을 수 있다
    session.asking = null;
    session.answer = answer;
    if (answer.lesson) openDiagram(answer.lesson);
  });
}

const keyOf = ({ board, ko, captured }, color, { rules, komi }, name, visits) => [
  board.flat().join(""), JSON.stringify(ko), captured[1] - captured[2], color, rules, komi, name, visits,
].join("/");

function remember(key, answer) {
  answers.delete(key);
  answers.set(key, answer); // 방금 쓴 것이 맨 뒤로 간다
  if (answers.size > REMEMBER) answers.delete(answers.keys().next().value);
}

// ───────── 화면에 보일 것 ─────────

// 질문하기를 열지 않았으면 null
//   position  그릴 국면. 답을 보고 있을 때는 diagram.js의 것을 쓴다
//   stones    여기서 놓은 돌들 [{ x, y, color }]. 파란색으로 그린다
//   message   바둑판 아래에 적을 것. verdict.js의 describeVerdict와 같은 모양에 ratio(어디까지 했는지. 0~1)를 더한 것
//   button    오른쪽 단추 { text, act }. act가 없으면 누를 수 없다
//   canPlace  바둑판을 누르면 돌을 놓을 수 있는지. 답을 찾는 동안에는 놓을 수 없다
//   canUndo   무를 돌이 있는지
export function askView() {
  if (!session) return null;
  const { trail, start, asking } = session;
  return {
    position: trail.at(-1),
    stones: trail.slice(start + 1).map(({ lastMove }) => lastMove),
    ...describe(),
    canPlace: asking === null,
    canUndo: trail.length > 1,
  };
}

function describe() {
  const { trail, start, asking, answer } = session;
  const say = (headline, detail = "", ratio) => ({ tone: "ask", name: "질문하기", headline, detail, ratio });
  if (asking) {
    const { title, detail, button, ratio, brief } = describeWait();
    if (button) return { message: say(title, detail), button: { text: button, act: retry } };
    return { message: say(brief ? "수를 읽고 있어요" : title, brief ? "" : detail, ratio ?? asking.done / MOST), button: { text: "읽는 중" } };
  }
  if (answer) return { message: { ...describeVerdict(answer.item), basis: "" }, button: { text: "다시 두기", act: () => change(takeBack) } };

  const canAsk = trail.length > 1 && !trail.at(-1).lastMove.pass;
  const button = { text: "질문", act: canAsk ? ask : undefined };
  if (trail.length - 1 > start) return { message: say("이 수를 물어볼까요?", "이어서 더 놓아 봐도 돼요."), button };
  const color = nextColor() === BLACK ? "흑" : "백";
  return { message: say(`${color}을 놓아 보세요`, canAsk ? "방금 둔 수를 물어봐도 돼요." : "바둑판을 누르면 돌이 놓여요."), button };
}

export function setUpAsk(callbacks) {
  ({ settings, network, known, redraw, change } = callbacks);
}
