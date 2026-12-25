// 그림(SVG)에 선이나 원 같은 도형 하나를 만들어 붙인다. 바둑판과 그래프가 함께 쓴다.
export function addShape(parent, name, attributes, text) {
  const shape = document.createElementNS("http://www.w3.org/2000/svg", name);
  for (const key in attributes) {
    shape.setAttribute(key, attributes[key]);
  }
  if (text !== undefined) shape.textContent = text;
  parent.append(shape);
  return shape;
}

// 수의 등급 표시. 손해가 클수록 큰 동그라미이고, 아쉬운 수는 속이 비어 있다.
// 색을 구별하기 어려워도 모양으로 알 수 있게 한 것이다.
const RADIUS = { blunder: 6, mistake: 4.4, slip: 3.8, good: 4.4 };

export function addMark(parent, grade, x, y) {
  addShape(parent, "circle", { cx: x, cy: y, r: RADIUS[grade] + 1.6, class: "mark-ring" });
  addShape(parent, "circle", { cx: x, cy: y, r: RADIUS[grade], class: `mark-${grade}` });
}

// 글자 옆에 놓는 작은 등급 표시
export function markIcon(grade) {
  const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  icon.setAttribute("viewBox", "-8 -8 16 16");
  icon.setAttribute("class", "mark");
  icon.setAttribute("aria-hidden", "true");
  addMark(icon, grade, 0, 0);
  return icon;
}
