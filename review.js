// 기보 한 판의 분석을 처음부터 끝까지 진행한다. 화면은 모르고, 바뀔 때마다 onChange를 부른다.
//
// 두 번에 나누어 읽는다.
//   1. 훑기   모든 국면을 순서대로 짧게 읽는다
//   2. 확인   악수와 좋은 수로 보이는 수를 골라 앞뒤 국면을 깊이 읽는다.
//             짧게 읽으면 엔진도 착각할 수 있어서, 악수라고 말하기 전에 다시 보는 것이다

import { opponent } from "./rules.js";
import { gameRules } from "./engine-input.js";
import { DEEP, QUICK, judgeAll } from "./judge.js";
import { EngineLost } from "./engine.js";

// 악수 기준의 80%만 되어도 다시 확인한다. 짧게 읽어 4집 손해로 보인 수가 깊이 읽으면 5집을 넘기도 한다.
const SUSPECT = 0.8;

const MAX_LOST = 3;   // 엔진이 잇달아 이만큼 멈추면 포기한다
const RECENT = 30;    // 속도는 최근에 읽은 이만큼만 보고 계산한다

export class Review {
  job = null;         // 지금 하고 있는 분석. 없으면 null
  phase = null;       // "download" | "prepare" | "scan" | "check"
  downloaded = 0;     // 신경망을 내려받은 비율. 0~1
  wanted = null;      // 사용자가 고른 신경망
  network = null;     // 실제로 읽은 신경망. 고른 것이 이 기기에서 안 되면 다를 수 있다
  backend = null;     // "webgpu"(그래픽 칩) 또는 "wasm"(CPU)
  elapsed = 0;        // 읽는 데 걸린 시간(밀리초)
  times = { quick: [], deep: [] }; // 최근에 국면 하나를 읽는 데 걸린 시간들(밀리초)
  pause = 1000;       // 엔진이 멈추면 이만큼 쉬었다가 다시 시작한다(밀리초)

  constructor(kifu, positions) {
    this.positions = positions;
    this.moves = kifu.moves.slice(0, positions.length - 1);
    this.firstColor = kifu.firstColor;
    this.rules = gameRules(kifu);
    // readings[n]은 n수까지 둔 국면을 읽은 결과. 아직 안 읽었으면 null
    this.readings = positions.map(() => null);
  }

  get running() {
    return this.job !== null;
  }

  // number수까지 둔 국면에서 다음에 둘 색
  colorAt(number) {
    if (this.moves[number]) return this.moves[number].color;
    return number > 0 ? opponent(this.moves[number - 1].color) : this.firstColor;
  }

  judge(limits) {
    return judgeAll(this.moves, this.readings, limits);
  }

  // 아직 한 번도 읽지 않은 국면 수
  get unread() {
    return this.readings.filter((reading) => !reading).length;
  }

  // 깊이 읽어야 할 국면들. 손해가 큰 수의 앞뒤부터.
  // 아쉬운 수까지 모두 다시 읽으면 시간이 두 배로 걸려서 빼 두었다.
  toCheck(limits) {
    const numbers = this.judge(limits)
      .filter((judged) => !judged.checked && (judged.drop >= limits.mistake * SUSPECT || judged.grade === "good"))
      .sort((a, b) => b.drop - a.drop)
      .flatMap(({ number }) => [number - 1, number])
      .filter((number) => !this.readings[number].deep);
    return [...new Set(numbers)];
  }

  isFinished(limits) {
    return this.unread === 0 && this.toCheck(limits).length === 0;
  }

  // 남은 시간(초). 아직 모르면 null
  secondsLeft(limits) {
    const { unread } = this;
    const quick = median(this.times.quick);
    const deep = median(this.times.deep) ?? (quick && (quick * DEEP) / QUICK);
    if (deep === null || (unread > 0 && quick === null)) return null;
    // 훑는 중에는 남은 부분에서도 지금까지와 같은 비율로 의심스러운 수가 나온다고 어림한다
    const total = this.readings.length;
    const checks = this.toCheck(limits).length * (total / Math.max(1, total - unread));
    return (unread * (quick ?? 0) + checks * deep) / 1000;
  }

  // 1초에 하는 수읽기 횟수. 아직 모르면 null
  get speed() {
    const deep = median(this.times.deep);
    if (deep) return (DEEP * 1000) / deep;
    const quick = median(this.times.quick);
    return quick ? (QUICK * 1000) / quick : null;
  }

  // 분석을 시작하거나 멈춘 곳부터 이어서 한다.
  // 도중에 settings의 기준을 바꾸면 바로 따르고, 신경망을 바꾸면 다음에 시작할 때부터 따른다.
  // 끝까지 마치면 true, 멈추면 false. 더 할 수 없는 문제가 생기면 오류를 던진다.
  async run(engine, settings, onChange) {
    this.stop();
    const job = { engine, lost: 0 };
    const wanted = settings.network;
    this.job = job;
    const isMine = () => this.job === job; // 멈추거나 새로 시작하면 거짓이 된다
    const change = (phase) => {
      if (!isMine()) return;
      this.phase = phase;
      onChange();
    };
    try {
      while (isMine()) {
        try {
          await this.prepare(engine, wanted, change, isMine);
          await this.readAll(job, settings, change, isMine);
          return isMine();
        } catch (error) {
          if (!isMine()) return false;
          // 다른 앱에 다녀오면 아이폰이 그래픽 칩을 거두어 가기도 한다. 다시 준비해서 이어 간다.
          if (!(error instanceof EngineLost) || ++job.lost >= MAX_LOST) throw error;
          await new Promise((resolve) => setTimeout(resolve, this.pause));
        }
      }
      return false;
    } finally {
      // 끝까지 갔거나 문제가 생겼다. 엔진을 꺼서 메모리를 돌려준다.
      // 멈춘 작업이라면 stop이 이미 껐고, 지금 켜진 것은 다음 작업의 엔진일 수 있으니 건드리지 않는다.
      if (isMine()) this.stop();
      onChange();
    }
  }

  async prepare(engine, wanted, change, isMine) {
    this.downloaded = 0;
    change("prepare");
    // 이어서 할 때는 앞에서 쓰던 신경망을 그대로 쓴다.
    // 신경망이 다르면 집 계산이 조금씩 달라서 섞어 쓸 수 없다.
    const resuming = this.network !== null && this.wanted === wanted;
    await engine.start(resuming ? this.network : wanted, ({ stage, ratio }) => {
      if (stage === "download" && isMine()) this.downloaded = ratio;
      change(stage);
    });
    if (!isMine()) return;
    if (resuming) {
      // 그래픽 칩을 잠깐 못 쓰게 되어 다른 방식으로 켜졌다. 읽은 것을 버리지 말고 다시 켜 본다.
      if (engine.network !== this.network || engine.backend !== this.backend) throw new EngineLost();
      return;
    }
    this.readings.fill(null);
    this.times = { quick: [], deep: [] };
    this.elapsed = 0;
    this.wanted = wanted;
    this.network = engine.network;
    this.backend = engine.backend;
  }

  async readAll(job, settings, change, isMine) {
    while (isMine()) {
      const unread = this.readings.indexOf(null);
      const number = unread >= 0 ? unread : this.toCheck(settings.limits)[0];
      if (number === undefined) return;
      const deep = unread < 0;
      change(deep ? "check" : "scan");
      if (!isMine()) return; // 화면을 바꾸는 사이에 멈추기를 눌렀다

      const start = performance.now();
      const reading = await job.engine.read(this.positions[number], this.colorAt(number), this.rules, deep ? DEEP : QUICK);
      if (!isMine()) return;
      const time = performance.now() - start;
      this.elapsed += time;
      const times = deep ? this.times.deep : this.times.quick;
      times.push(time);
      if (times.length > RECENT) times.shift();
      this.readings[number] = { ...reading, deep };
      job.lost = 0;
    }
  }

  // 멈추고 엔진을 끈다. 지금까지 읽은 것은 남는다.
  stop() {
    const { job } = this;
    this.job = null;
    this.phase = null;
    job?.engine.close();
  }
}

// 가운데 값. 평균과 달리, 다른 앱에 다녀오느라 오래 걸린 때가 섞여도 흔들리지 않는다.
function median(numbers) {
  const sorted = [...numbers].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? null;
}
