// 형세 그래프. 가로는 수순, 세로는 집 차이다.
// 가운데 기준선(0)보다 위면 흑이, 아래면 백이 앞선 것이다.
// 누르거나 옆으로 끌면 그 수로 옮겨 가므로 슬라이더를 대신한다.

import { addMark, addShape } from "./svg.js";

const LEFT = 48;    // 눈금 이름이 들어갈 왼쪽 여백
const RIGHT = 12;
const TOP = 10;
const BOTTOM = 22;  // 수순이 들어갈 아래 여백
const NEAR = 14;    // 표시에서 이만큼 가까운 곳을 누르면 그 수로 간다
const SHAKE = 4;    // 손가락이 이만큼은 움직여야 끄는 것으로 본다

// 눈금 간격을 보기 좋은 수로 고른다. 칸의 수가 most를 넘지 않게 한다.
const pickStep = (range, most) => [5, 10, 20, 50, 100].find((step) => range / step <= most) ?? 200;

export class Graph {
  // onPick에는 고른 수의 번호를 알려 준다.
  constructor(svg, onPick) {
    this.svg = svg;
    this.onPick = onPick;
    this.data = null;
    this.places = [];   // 표시들의 자리 [{ number, x, y }]
    new ResizeObserver(() => this.draw(this.data)).observe(svg);
    this.listen();
  }

  // data: { readings: 국면마다 읽은 결과(없으면 null), marks: 표시할 수 [{ number, grade }], index: 지금 보는 국면 }
  draw(data) {
    this.data = data;
    const { svg } = this;
    const { width, height } = svg.getBoundingClientRect();
    if (!data || !width) return; // 아직 화면에 없다

    const { readings, marks, index } = data;
    const leads = readings.filter(Boolean).map((reading) => reading.lead);
    const low = Math.min(-5, ...leads);
    const high = Math.max(5, ...leads);
    const step = pickStep(high - low, 3.5);
    const bottom = Math.floor(low / step) * step;
    const top = Math.ceil(high / step) * step;
    const end = readings.length - 1;
    const x = (number) => LEFT + ((width - LEFT - RIGHT) * number) / Math.max(1, end);
    const y = (lead) => TOP + ((height - TOP - BOTTOM) * (top - lead)) / (top - bottom);

    svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    svg.replaceChildren();

    // 가로 눈금선과 이름
    for (let lead = bottom; lead <= top; lead += step) {
      addShape(svg, "line", { x1: LEFT, x2: width - RIGHT, y1: y(lead), y2: y(lead), class: lead === 0 ? "graph-base" : "graph-grid" });
      const name = lead === 0 ? "0" : `${lead > 0 ? "흑" : "백"} ${Math.abs(lead)}`;
      addShape(svg, "text", { x: LEFT - 7, y: y(lead) + 4, class: "graph-text graph-lead" }, name);
    }
    const every = pickStep(end, 6);
    for (let number = every; number <= end; number += every) {
      addShape(svg, "text", { x: x(number), y: height - 5, class: "graph-text graph-number" }, `${number}`);
    }

    // 읽은 곳까지의 선. 기준선과의 사이는 옅게 칠한다.
    const points = readings.flatMap((reading, number) => (reading ? [`${x(number).toFixed(1)},${y(reading.lead).toFixed(1)}`] : []));
    if (points.length > 1) {
      const lastRead = readings.findLastIndex(Boolean);
      addShape(svg, "polygon", { points: `${x(0)},${y(0)} ${points.join(" ")} ${x(lastRead)},${y(0)}`, class: "graph-area" });
      addShape(svg, "polyline", { points: points.join(" "), class: "graph-line" });
    }

    // 지금 보고 있는 곳
    addShape(svg, "line", { x1: x(index), x2: x(index), y1: TOP - 4, y2: height - BOTTOM + 4, class: "graph-now" });

    this.places = marks.map(({ number, grade }) => ({ number, grade, x: x(number), y: y(readings[number].lead) }));
    for (const place of this.places) addMark(svg, place.grade, place.x, place.y);

    if (readings[index]) addShape(svg, "circle", { cx: x(index), cy: y(readings[index].lead), r: 5, class: "graph-dot" });
  }

  // 누른 곳이 몇 번째 수인지
  numberAt(event) {
    const box = this.svg.getBoundingClientRect();
    const ratio = (event.clientX - box.left - LEFT) / (box.width - LEFT - RIGHT);
    return Math.round(Math.max(0, Math.min(1, ratio)) * (this.data.readings.length - 1));
  }

  // 누른 곳 가까이에 표시가 있으면 그 수, 없으면 null. 한 수의 폭이 1mm도 안 되어 손가락으로 꼭 맞추기 어렵다.
  markAt(event) {
    const box = this.svg.getBoundingClientRect();
    const distance = (place) => Math.hypot(event.clientX - box.left - place.x, event.clientY - box.top - place.y);
    const [nearest] = this.places.toSorted((a, b) => distance(a) - distance(b));
    return nearest && distance(nearest) <= NEAR ? nearest.number : null;
  }

  listen() {
    const { svg } = this;
    let pointer = null; // 누르고 있는 손가락의 번호
    let startX = 0;
    let dragging = false;
    svg.addEventListener("pointerdown", (event) => {
      if (pointer !== null || event.button !== 0 || !this.data) return;
      pointer = event.pointerId;
      startX = event.clientX;
      dragging = false;
      svg.setPointerCapture(pointer);
    });
    svg.addEventListener("pointermove", (event) => {
      if (event.pointerId !== pointer) return;
      dragging ||= Math.abs(event.clientX - startX) > SHAKE;
      if (dragging) this.onPick(this.numberAt(event));
    });
    svg.addEventListener("pointerup", (event) => {
      if (event.pointerId !== pointer) return;
      pointer = null;
      if (!dragging) this.onPick(this.markAt(event) ?? this.numberAt(event));
    });
    // 위아래로 끌면 화면을 넘기려는 것이므로 브라우저가 가져간다
    svg.addEventListener("pointercancel", () => { pointer = null; });
  }
}
