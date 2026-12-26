// 참고도 화면. 악수 하나의 두 그림 가운데 하나를 골라, 돌을 한 수씩 놓으며 보여 준다.
// 바둑판에 그리는 일은 app.js가 한다. 여기서는 무엇을 그릴지 정하고 설명과 단추를 맡는다.

const FIRST = 500; // 첫 돌이 놓이기까지. 1000이 1초
const EACH = 700;  // 그다음 돌이 하나씩 놓이는 사이

const element = (id) => document.getElementById(id);
const tabs = { better: element("show-better"), worse: element("show-worse") };
// 화면이 움직이는 것을 줄여 달라고 기기에 설정해 둔 사람에게는 한꺼번에 보여 준다
const calm = matchMedia("(prefers-reduced-motion: reduce)");

let lesson = null;   // 보고 있는 참고도. lesson.js의 makeLesson이 만든 것. 없으면 null
let name = "better"; // 두 그림 가운데 보고 있는 것. "better" | "worse"
let step = 0;        // 몇 번 돌까지 놓았는지
let timer = null;    // 다음 돌을 저절로 놓을 시계
let redraw;          // 화면 전체를 다시 그린다. app.js가 알려 준다

export function openDiagram(opened) {
  lesson = opened;
  play("better");
}

export function closeDiagram() {
  clearTimeout(timer);
  lesson = null;
}

// 지금 바둑판에 그릴 것. 참고도를 보고 있지 않으면 null
//   position        그릴 국면
//   diagram         번호와 표시. board.js의 설명
//   step, last      몇 번 돌까지 놓았는지와 마지막 번호
export function diagramView() {
  if (!lesson) return null;
  const { moves, positions, triangles, squares } = lesson[name];
  const last = moves.length;
  return {
    position: positions[step],
    diagram: { numbers: moves.slice(0, step), real: lesson.real, triangles, squares: step === last ? squares : [] },
    step,
    last,
  };
}

// 그림을 골라 처음부터 돌을 하나씩 저절로 놓는다.
function play(chosen) {
  clearTimeout(timer);
  name = chosen;
  const last = lesson[name].moves.length;
  step = calm.matches ? last : 0;
  const placeNext = () => {
    step++;
    if (step < last) timer = setTimeout(placeNext, EACH);
    redraw();
  };
  if (step < last) timer = setTimeout(placeNext, FIRST);
}

// 손으로 넘기면 저절로 놓기는 그만둔다.
export function goToStep(number) {
  clearTimeout(timer);
  step = Math.max(0, Math.min(lesson[name].moves.length, number));
  redraw();
}

export function drawDiagramPanel() {
  if (!lesson) return;
  tabs.worse.textContent = lesson.real.grade === "slip" ? "아쉬운 까닭" : "악수가 나쁜 까닭";
  for (const key in tabs) {
    tabs[key].setAttribute("aria-pressed", key === name);
    const box = element(`lesson-${key}`);
    const [words, legend] = box.children;
    words.replaceChildren(...lessonParts(lesson[key]));
    legend.hidden = lesson[key].squares.length === 0;
    box.classList.toggle("behind", key !== name);
  }
  const last = lesson[name].moves.length;
  element("step-back").disabled = step === 0;
  element("step-on").disabled = step === last;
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
  ({ redraw } = callbacks);
  const listen = (button, action) => button.addEventListener("click", () => {
    action();
    redraw();
  });
  listen(tabs.better, () => play("better"));
  listen(tabs.worse, () => play("worse"));
  listen(element("replay"), () => play(name));
  element("step-back").addEventListener("click", () => goToStep(step - 1));
  element("step-on").addEventListener("click", () => goToStep(step + 1));
}
