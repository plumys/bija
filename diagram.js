// 참고도 화면. 그림 하나를 골라 돌을 한 수씩 놓으며 보여 준다. 질문하기의 답도 여기서 보여 준다.
// 바둑판에 그리는 일은 app.js가 한다. 여기서는 무엇을 그릴지 정하고 설명과 단추를 맡는다.

const FIRST = 500; // 첫 돌이 놓이기까지. 1000이 1초
const EACH = 700;  // 그다음 돌이 하나씩 놓이는 사이
const FADE = 300;  // 놓은 돌이 스르르 나타나는 시간. style.css의 .appear와 같게

const element = (id) => document.getElementById(id);
const tabs = [element("picture-0"), element("picture-1")];
const boxes = [element("lesson-0"), element("lesson-1")];
// 화면이 움직이는 것을 줄여 달라고 기기에 설정해 둔 사람에게는 한꺼번에 보여 준다
const calm = matchMedia("(prefers-reduced-motion: reduce)");

let lesson = null;   // 보고 있는 참고도. lesson.js의 makeLesson이 만든 것. 없으면 null
let chosen = 0;      // 그림들 가운데 보고 있는 것
let step = 0;        // 몇 번 돌까지 놓았는지
let placedAt = 0;    // 마지막 돌을 놓은 때. performance.now()의 값
let timer = null;    // 다음 돌을 저절로 놓을 시계
let redraw;          // 화면 전체를 다시 그린다. app.js가 알려 준다
let change;          // 앞 화면이 스르르 사라지며 바뀌게 한다. app.js가 알려 준다

// place: closeDiagram이 돌려준 것. 있으면 닫을 때 보던 자리에서 멈춘 채로 연다
export function openDiagram(opened, place = null) {
  lesson = opened;
  if (place) ({ chosen, step } = place);
  else play(0);
}

// 닫는다. 나중에 보던 자리에서 다시 열 때 쓸 것을 돌려준다. 열려 있지 않았으면 null
export function closeDiagram() {
  clearTimeout(timer);
  const place = lesson && { lesson, chosen, step };
  lesson = null;
  return place;
}

// 지금 바둑판에 그릴 것. 참고도를 보고 있지 않으면 null
//   position        그릴 국면
//   path            그림이 시작한 국면부터 position까지
//   diagram         번호와 표시. board.js의 설명
//   step, last      몇 번 돌까지 놓았는지와 마지막 번호
export function diagramView() {
  if (!lesson) return null;
  const { moves, positions, triangles, squares } = lesson.pictures[chosen];
  const last = moves.length;
  const age = performance.now() - placedAt;
  return {
    position: positions[step],
    path: positions.slice(0, step + 1),
    diagram: {
      numbers: moves.slice(0, step),
      real: lesson.real,
      triangles,
      squares: step === last ? squares : [],
      fresh: step > 0 && age < FADE ? age : null,
    },
    step,
    last,
  };
}

// 그림을 골라 처음부터 돌을 하나씩 저절로 놓는다.
function play(number) {
  clearTimeout(timer);
  chosen = number;
  const last = lesson.pictures[chosen].moves.length;
  step = calm.matches ? last : 0;
  const placeNext = () => {
    step++;
    placedAt = performance.now();
    if (step < last) timer = setTimeout(placeNext, EACH);
    redraw();
  };
  if (step < last) timer = setTimeout(placeNext, FIRST);
}

// 손으로 넘기면 저절로 놓기는 그만둔다.
export function goToStep(number) {
  clearTimeout(timer);
  const next = Math.max(0, Math.min(lesson.pictures[chosen].moves.length, number));
  placedAt = next > step ? performance.now() : -Infinity; // 돌을 무를 때는 남은 돌이 다시 나타나지 않게 한다
  step = next;
  redraw();
}

export function drawDiagramPanel() {
  if (!lesson) return;
  const { pictures } = lesson;
  element("pictures").hidden = pictures.length < 2;
  boxes.forEach((box, i) => {
    const picture = pictures[i];
    box.hidden = !picture;
    if (!picture) return;
    tabs[i].textContent = picture.title;
    tabs[i].dataset.tone = box.dataset.tone = picture.tone;
    tabs[i].setAttribute("aria-pressed", i === chosen);
    const [words, legend] = box.children;
    words.replaceChildren(...lessonParts(picture));
    legend.hidden = picture.squares.length === 0;
    box.classList.toggle("behind", i !== chosen);
  });
  const last = pictures[chosen].moves.length;
  element("step-place").textContent = `${step} / ${last}`;
  element("step-back").disabled = step === 0;
  element("step-on").disabled = element("step-end").disabled = step === last;
  element("replay").disabled = last === 0;
}

// 설명에서 결론 문장만 굵게 따로 적는다
function lessonParts({ text, point }) {
  if (!point) return [text];
  const [before, after] = text.split(point);
  const strong = document.createElement("strong");
  strong.textContent = point;
  return [before, strong, after];
}

export function setUpDiagram(callbacks) {
  ({ redraw, change } = callbacks);
  tabs.forEach((tab, i) => tab.addEventListener("click", () => {
    if (i !== chosen) change(() => play(i));
  }));
  element("replay").addEventListener("click", () => {
    play(chosen);
    redraw();
  });
  element("step-back").addEventListener("click", () => goToStep(step - 1));
  element("step-on").addEventListener("click", () => goToStep(step + 1));
  element("step-end").addEventListener("click", () => goToStep(Infinity));
}
