// 기보 한 판의 분석을 처음부터 끝까지 진행한다. 화면은 모르고, 바뀔 때마다 onChange를 부른다.
//
// 세 번에 나누어 읽는다.
//   1. 훑기     모든 국면을 순서대로 짧게 읽는다
//   2. 확인     악수와 좋은 수로 보이는 수를 골라 앞뒤 국면을 깊이 읽는다.
//               짧게 읽으면 엔진도 착각할 수 있어서, 악수라고 말하기 전에 다시 보는 것이다
//   3. 참고도   악수와 좋은 수마다 두 참고도의 끝에서 누구 땅이 될지 읽어 둔다. 견주어 보면 왜 손해나 이득인지 알 수 있다.
//               좋은 수는 그 전에, 다른 곳에 두었으면 정말 손해였을지 깊이 읽어 본다
//
// 국면을 읽을 때마다 누구 땅이 될지도 함께 적어 둔다. 그래서 분석한 기보는 어느 장면이든 바로 계가할 수 있다.

import { opponent } from "./rules.js";
import { toLand } from "./count.js";
import { gameRules } from "./engine-input.js";
import { DEFAULT_VISITS, isBad, judgeAll, quickOf, rivalOf } from "./judge.js";
import { EngineLost } from "./engine.js";
import { readEnds, readOther } from "./study.js";
import { kindOf, makeStudy } from "./variation.js";

// 앞에서 읽을 때는 되던 신경망이나 그래픽 칩을 이제 쓸 수 없다는 뜻. 이어서 할 수는 없지만 처음부터는 다시 할 수 있다.
export class EngineChanged extends EngineLost {}

// 악수 기준의 80%만 되어도 다시 확인한다. 짧게 읽어 4집 손해로 보인 수가 깊이 읽으면 5집을 넘기도 한다.
const SUSPECT = 0.8;

const MAX_LOST = 3;   // 엔진이 잇달아 이만큼 멈추면 포기한다
const RECENT = 30;    // 속도는 최근에 읽은 이만큼만 보고 계산한다
const VERSION = 1;    // 보관하는 모양. 읽는 방법이나 모양을 바꾸면 하나 올린다. 예전 것은 버리고 다시 읽는다

export class Review {
  job = null;         // 지금 하고 있는 분석. 없으면 null
  phase = null;       // "download" | "prepare" | "scan" | "check" | "study"
  downloaded = 0;     // 신경망을 내려받은 비율. 0~1
  wanted = null;      // 사용자가 고른 신경망
  network = null;     // 실제로 읽은 신경망. 고른 것이 이 기기에서 안 되면 다를 수 있다
  backend = null;     // "webgpu"(그래픽 칩) 또는 "wasm"(CPU)
  visits = null;      // 깊이 읽을 때의 수읽기 횟수. 빠르게 훑을 때는 judge.js의 quickOf를 따른다
  elapsed = 0;        // 읽는 데 걸린 시간(밀리초)
  times = { quick: [], deep: [] }; // 최근에 국면 하나를 읽는 데 걸린 시간들(밀리초)
  pause = 1000;       // 엔진이 멈추면 이만큼 쉬었다가 다시 시작한다(밀리초)
  // 분석하는 중에도 먼저 읽어 줄 것. 계가와 질문하기가 부탁한다. 모양은 reader.js의 설명. 없으면 null
  nextWish = () => null;

  constructor(kifu, positions) {
    this.id = kifu.id; // 보관함에서 찾을 이름
    this.positions = positions;
    this.moves = kifu.moves.slice(0, positions.length - 1);
    this.firstColor = kifu.firstColor;
    this.rules = gameRules(kifu);
    // readings[n]은 n수까지 둔 국면을 읽은 결과. 아직 안 읽었으면 null
    this.readings = positions.map(() => null);
    // lands[n]은 그 국면의 계가에 쓸 것. count.js의 toLand. 아직 안 읽었으면 null
    this.lands = positions.map(() => null);
    // 악수나 좋은 수의 번호 → 두 참고도의 끝에서 누구 땅이 될지. reasons.js의 owners
    this.owners = new Map();
    // 좋은 수의 번호 → 견주어 볼 다른 곳에 두었을 때. study.js의 readOther
    this.others = new Map();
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
    return judgeAll(this.moves, this.readings, limits, this.others);
  }

  // 판정(item. judge.js의 judgeMove)한 수를 가르치는 데 필요한 것. lesson.js의 makeLesson에 준다
  sceneOf(item) {
    const { number, move, grade } = item;
    const readings = { before: this.readings[number - 1], after: this.readings[number] };
    return {
      before: this.positions[number - 1],
      after: this.positions[number],
      readings,
      item,
      other: isBad(grade) ? null : this.others.get(number) ?? rivalOf(move, readings.before),
      owners: this.owners.get(number) ?? null,
    };
  }

  // number수까지 둔 국면의 계가에 쓸 것. 아직 읽지 않았으면 null
  // 집 차이와 승률은 그래프에 나오는 것과 같은 값을 쓴다. 땅만 읽고 분석은 하지 않은 국면이면 땅을 읽을 때 본 값을 쓴다.
  landAt(number) {
    const land = this.lands[number];
    const reading = this.readings[number];
    return land && reading ? { ...land, lead: reading.lead, winRate: reading.winRate } : land;
  }

  // 아직 한 번도 읽지 않은 국면 수
  get unread() {
    return this.readings.filter((reading) => !reading).length;
  }

  // 국면을 하나라도 읽었는지
  get started() {
    return this.unread < this.readings.length;
  }

  // 분석을 어디까지 했는지: "none"(시작 전) | "part"(하다가 멈춤) | "done"(다 함)
  progress(limits) {
    if (!this.started) return "none";
    return this.isFinished(limits) ? "done" : "part";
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

  // 참고도를 준비해야 할 수들의 번호. 악수부터
  toStudy(limits) {
    const numbers = (...grades) => this.judge(limits)
      .filter(({ number, grade }) => grades.includes(grade) && !this.owners.has(number))
      .map(({ number }) => number);
    return [...numbers("blunder", "mistake"), ...numbers("good")];
  }

  // 다음에 할 일 { phase, number }. 다 했으면 null
  nextTask(limits) {
    const unread = this.readings.indexOf(null);
    if (unread >= 0) return { phase: "scan", number: unread };
    const [check] = this.toCheck(limits);
    if (check !== undefined) return { phase: "check", number: check };
    const [study] = this.toStudy(limits);
    return study !== undefined ? { phase: "study", number: study } : null;
  }

  isFinished(limits) {
    return this.nextTask(limits) === null;
  }

  // 남은 시간(초). 아직 모르면 null
  secondsLeft(limits) {
    const { unread } = this;
    const quick = median(this.times.quick);
    const deep = median(this.times.deep) ?? (quick && (quick * this.visits) / quickOf(this.visits));
    if (deep === null || (unread > 0 && quick === null)) return null;
    // 훑는 중에는 남은 부분에서도 지금까지와 같은 비율로 의심스러운 수가 나온다고 어림한다
    const total = this.readings.length;
    const growth = total / Math.max(1, total - unread);
    const studies = this.judge(limits).filter(({ number, grade }) => grade && grade !== "slip" && !this.owners.has(number));
    const others = studies.filter(({ number, grade }) => grade === "good" && !this.others.has(number)).length;
    const checks = (this.toCheck(limits).length + others) * growth;
    const ends = studies.length * 2 * growth; // 수 하나에 참고도 두 개
    return ((unread + ends) * (quick ?? 0) + checks * deep) / 1000;
  }

  // 1초에 하는 수읽기 횟수. 아직 모르면 null
  get speed() {
    const deep = median(this.times.deep);
    if (deep) return (this.visits * 1000) / deep;
    const quick = median(this.times.quick);
    return quick ? (quickOf(this.visits) * 1000) / quick : null;
  }

  // 지금 설정대로 하려면 읽은 것을 버리고 처음부터 다시 읽어야 하는지.
  // 신경망이 다르면 집 계산이 조금씩 달라서 섞어 쓸 수 없고, 횟수를 늘렸으면 앞에서 덜 읽은 것이 아쉽다.
  // 횟수를 줄였을 때는 남은 것만 줄여서 읽으면 된다.
  isOutdated({ network, visits }) {
    return this.wanted !== network || visits > this.visits;
  }

  // 분석을 시작하거나 멈춘 곳부터 이어서 한다.
  // 도중에 settings의 기준을 바꾸면 바로 따르고, 신경망이나 수읽기 횟수를 바꾸면 다음에 시작할 때부터 따른다.
  // 끝까지 마치면 true, 멈추면 false. 더 할 수 없는 문제가 생기면 오류를 던진다.
  async run(engine, settings, onChange) {
    this.stop();
    const job = { engine, lost: 0 };
    const { network, visits } = settings;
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
          await this.prepare(engine, { network, visits }, change, isMine);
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
    // 이어서 할 때는 앞에서 실제로 쓰던 신경망을 그대로 쓴다
    const resuming = this.network !== null && !this.isOutdated(wanted);
    await engine.start(resuming ? this.network : wanted.network, ({ stage, ratio }) => {
      if (stage === "download" && isMine()) this.downloaded = ratio;
      change(stage);
    });
    if (!isMine()) return;
    // 그래픽 칩을 잠깐 못 쓰게 되면 다른 방식으로 켜진다. 읽은 것을 버리지 말고 다시 켜 본다.
    const slower = this.backend === "webgpu" && engine.backend !== "webgpu";
    if (resuming && (engine.network !== this.network || slower)) throw new EngineChanged();
    if (!resuming) this.reset();
    if (this.visits !== wanted.visits) this.times = { quick: [], deep: [] };
    this.visits = wanted.visits;
    this.wanted = wanted.network;
    this.network = engine.network;
    this.backend = engine.backend;
  }

  // 읽은 것을 모두 버린다. 다음에 run을 부르면 처음부터 읽는다.
  reset() {
    this.readings.fill(null);
    this.lands.fill(null);
    this.owners.clear();
    this.others.clear();
    this.times = { quick: [], deep: [] };
    this.elapsed = 0;
    this.wanted = this.network = this.backend = this.visits = null;
  }

  async readAll(job, settings, change, isMine) {
    const read = (position, color, deep) => this.ask(job, isMine, position, color, deep ? this.visits : quickOf(this.visits));
    while (isMine()) {
      const task = this.nextTask(settings.limits);
      if (task) change(task.phase);
      if (!isMine()) return; // 화면을 바꾸는 사이에 멈추기를 눌렀다
      const wish = this.nextWish();
      if (wish) await this.grant(job, wish, isMine);
      else if (!task) return;
      else if (task.phase === "study") await this.readStudy(task.number, settings.limits, read);
      else await this.readPosition(task.number, task.phase === "check", read);
      if (isMine()) job.lost = 0;
    }
  }

  async readPosition(number, deep, read) {
    const answer = await read(this.positions[number], this.colorAt(number), deep);
    if (!answer) return;
    const { owners, ...reading } = answer;
    this.readings[number] = { ...reading, deep };
    this.lands[number] = toLand(answer);
  }

  // 부탁받은 국면을 순서를 건너뛰어 먼저 읽어 준다. 분석은 차례가 오면 따로 한다.
  async grant(job, { position, color, visits, onAnswer }, isMine) {
    const answer = await this.ask(job, isMine, position, color, visits);
    if (!answer) return;
    onAnswer(answer);
    await new Promise((resolve) => setTimeout(resolve)); // 질문하기는 답을 보고 다음 부탁을 낸다. 그럴 틈을 준다
  }

  // 악수나 좋은 수 하나의 참고도를 준비한다. 좋은 수는 두 번에 나누어, 먼저 다른 곳도 괜찮았는지부터 본다.
  // 괜찮았으면 좋은 수에서 빠지므로 다시 불리지 않는다
  async readStudy(number, limits, read) {
    const { before, after, readings, item, other } = this.sceneOf(this.judge(limits).find((judged) => judged.number === number));
    if (item.grade === "good" && !this.others.has(number)) {
      const answer = await readOther(before, readings.before, item.move, read);
      if (answer !== undefined) this.others.set(number, answer);
      return;
    }
    const study = makeStudy({ before, after, readings, kind: kindOf(item.grade), other });
    const owners = study && (await readEnds(study, read));
    if (owners || !study) this.owners.set(number, owners); // 참고도를 만들 수 없으면 null로 적어 두고 다시 하지 않는다
  }

  // 엔진에 국면 하나를 읽어 달라고 하고 걸린 시간을 잰다. 그 사이에 멈추었으면 null
  async ask(job, isMine, position, color, visits) {
    const start = performance.now();
    const reading = await job.engine.read(position, color, this.rules, visits, { owners: true });
    if (!isMine()) return null;
    const time = performance.now() - start;
    this.elapsed += time;
    const times = { [quickOf(this.visits)]: this.times.quick, [this.visits]: this.times.deep }[visits];
    times?.push(time);
    if (times?.length > RECENT) times.shift();
    return reading;
  }

  // 지금까지 읽은 것을 보관할 모양으로 꺼낸다. 아직 읽은 것이 없으면 null
  save() {
    if (!this.started) return null;
    const { wanted, network, backend, visits, elapsed, times, readings, lands, owners, others } = this;
    return {
      version: VERSION, wanted, network, backend, visits, elapsed,
      times: { quick: [...times.quick], deep: [...times.deep] },
      readings: [...readings], lands: [...lands], owners: new Map(owners), others: new Map(others),
    };
  }

  // save로 꺼내 둔 것을 되살린다. 되살렸으면 true, 쓸 수 없는 것이면 false
  restore(saved) {
    if (saved?.version !== VERSION || saved.readings.length !== this.readings.length) return false;
    // 예전에 보관한 것에는 없는 것도 있다. 계가할 땅(lands)은 계가할 때, 견주어 볼 다른 곳(others)은 이어서 분석할 때 읽는다
    const { wanted, network, backend, visits = DEFAULT_VISITS, elapsed, times, readings, lands = this.lands, owners, others = this.others } = saved;
    Object.assign(this, { wanted, network, backend, visits, elapsed, times, readings, lands, owners, others });
    return true;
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
