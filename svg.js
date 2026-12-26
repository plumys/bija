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

// 누구 땅인지 알려 주는 네모. color는 "black" 또는 "white"
export function addSquare(parent, color, x, y, size) {
  addShape(parent, "rect", { x: x - size / 2, y: y - size / 2, width: size, height: size, class: `square-${color}` });
}

// 계가할 때 그리는 네모의 크기. 확정가는 크게, 아직 바뀔 수 있는 세력집은 작게 그린다
export const LAND = { sure: 11, maybe: 5.5 };

// 글자 옆에 놓는 작은 그림
function makeIcon() {
  const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  icon.setAttribute("viewBox", "-8 -8 16 16");
  icon.setAttribute("class", "mark");
  icon.setAttribute("aria-hidden", "true");
  return icon;
}

export function markIcon(grade) {
  const icon = makeIcon();
  addMark(icon, grade, 0, 0);
  return icon;
}

// 이름 앞에 놓는 돌
export function stoneIcon(color) {
  const icon = makeIcon();
  addShape(icon, "circle", { cx: 0, cy: 0, r: 7, class: color });
  return icon;
}

// 바둑판에 놓인 네모와 똑같이 보이도록 바탕도 바둑판의 색으로 칠한다
export function squareIcon(color, size) {
  const icon = makeIcon();
  addShape(icon, "rect", { x: -8, y: -8, width: 16, height: 16, rx: 3, class: "tile" });
  addSquare(icon, color, 0, 0, size);
  return icon;
}
