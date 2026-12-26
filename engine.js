// 바둑 엔진(katago-web)과 이야기하는 부분.
// 신경망을 내려받아 준비하고, 국면을 읽어 달라고 부탁한다.

import { KataGoEngineClient } from "./engine/client.js";
import { engineInput } from "./engine-input.js";
import { toReading } from "./engine-output.js";
import { QUICK } from "./judge.js";
import { BLACK, newPosition } from "./rules.js";

// 고를 수 있는 신경망. size는 내려받는 크기(바이트)
export const NETWORKS = {
  strong: { file: "kata1-tf2-b10c384-s2941M-d5872M.bin.gz", size: 38245507 },
  light: { file: "g170e-b10c128-s1141046784-d204142634.bin.gz", size: 11138361 },
};

const STORAGE = "bija-networks"; // 내려받은 신경망을 넣어 두는 보관함 이름
const TIME_LIMIT = 300000;       // 한 국면은 길어도 5분까지만 읽는다. 짧으면 느린 기기에서 정한 횟수를 다 읽지 못한다
const RETURN_LIMIT = 10000;      // 다른 앱에서 돌아온 뒤 10초 안에 답이 없으면 다시 시작한다

// 읽는 도중에 보고하는 사이의 시간(밀리초). 정해 두면 예전에 저장된 답(후보가 빠져 있다) 대신 늘 새로 읽는다.
// 보고는 쓰지 않으므로 끝없이 길게 해 둔다. 땅까지 읽을 때 도중에 보고하면 katago-web이 멈추기도 한다.
const NEVER = Number.MAX_SAFE_INTEGER;

// 켤 때 풀어 보는 시험 문제. 덤이 없는 빈 바둑판이면 흑이 6~7집 앞서야 한다.
const EXAM = { komi: 0, least: 3, most: 11 };

const addressOf = (network) => new URL(`engine/models/${NETWORKS[network].file}`, import.meta.url).href;

// 엔진이 도중에 멈췄다는 뜻. 다시 준비하면 이어서 할 수 있다.
export class EngineLost extends Error {}

// 신경망을 내려받지 못했다는 뜻. message는 그대로 보여 줄 수 있는 말이다.
export class DownloadError extends Error {}

// ───────── 신경망 내려받기 ─────────

async function openStorage() {
  try {
    return await caches.open(STORAGE);
  } catch {
    return null; // 개인 정보 보호 모드 등에서는 보관함을 쓸 수 없다
  }
}

// 고른 신경망을 내려받지 않고 바로 쓸 수 있는지. 그래픽 칩이 없는 기기에서는 무엇을 고르든 작은 신경망을 쓴다.
export async function isDownloaded(network) {
  const storage = await openStorage();
  const has = async (name) => Boolean(await storage?.match(addressOf(name)));
  return (await has(network)) || (!(await hasGraphicsChip()) && (await has("light")));
}

// 처음 한 번만 내려받고, 다음부터는 기기에 보관해 둔 것을 쓴다.
async function download(network, onProgress, signal) {
  const address = addressOf(network);
  const storage = await openStorage();
  const saved = await storage?.match(address);
  if (saved) return saved.arrayBuffer();

  const { size } = NETWORKS[network];
  const parts = [];
  let received = 0;
  try {
    const response = await fetch(address, { signal });
    if (!response.ok) throw new Error(`${response.status} ${address}`);
    const reader = response.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value);
      received += value.length;
      onProgress(Math.min(1, received / size));
    }
    if (received < size) throw new Error(`${received} / ${size}`);
  } catch (error) {
    if (signal.aborted) throw new EngineLost();
    console.warn(error);
    throw new DownloadError("신경망 파일을 내려받지 못했어요. 인터넷 연결을 확인해 주세요.");
  }

  const file = new Blob(parts);
  try {
    await storage?.put(address, new Response(file));
  } catch {
    // 저장 공간이 모자라면 보관하지 않고 그냥 쓴다
  }
  return file.arrayBuffer();
}

// 보관해 둔 파일이 망가졌을 수도 있으니 지운다. 다음에는 새로 내려받는다.
async function forget(network) {
  await (await openStorage())?.delete(addressOf(network));
}

// 내려받아 둔 신경망을 모두 지운다. 지웠으면 true
export async function removeNetworks() {
  try {
    await caches.delete(STORAGE);
    return true;
  } catch {
    return false;
  }
}

// ───────── 엔진 ─────────

async function hasGraphicsChip() {
  try {
    return Boolean(await navigator.gpu?.requestAdapter());
  } catch {
    return false;
  }
}

// 화면이 보일 때까지 기다린다. 다른 앱을 보는 동안에는 그래픽 칩을 쓸 수 없다.
function whenVisible() {
  if (!document.hidden) return Promise.resolve();
  return new Promise((resolve) => document.addEventListener("visibilitychange", resolve, { once: true }));
}

export class Engine {
  client = null;
  network = null;   // 실제로 쓰고 있는 신경망
  backend = null;   // 실제로 쓰고 있는 방식. "webgpu"(그래픽 칩) 또는 "wasm"(CPU)
  requested = null; // 엔진에 부탁한 방식. 읽을 때도 같은 말로 부탁해야 신경망을 다시 읽지 않는다
  session = new AbortController(); // 켜는 도중에 꺼졌는지 알아보고, 내려받기도 멈추는 데 쓴다
  waiting = null;   // 지금 기다리고 있는 엔진의 답
  leaves = 0;       // 다른 앱으로 나간 횟수

  // 다른 앱으로 나가면 아이폰이 그래픽 칩을 거두어 가기도 한다. 그러면 엔진은 오류를 내거나 그대로 굳는다.
  // 그래서 나간 횟수를 세어 두고, 돌아온 뒤에도 답이 없으면 끈다. 끄면 부른 쪽이 다시 시작한다.
  constructor() {
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) {
        this.leaves += 1;
        return;
      }
      const { waiting } = this;
      if (!waiting || this.requested !== "webgpu") return;
      setTimeout(() => { if (this.waiting === waiting) this.close(); }, RETURN_LIMIT);
    });
  }

  // 엔진을 켠다. onStage에는 { stage: "download", ratio } 또는 { stage: "prepare" }를 알려 준다.
  // 고른 신경망이 이 기기에서 안 되면 작은 신경망으로, 그래도 안 되면 CPU로 바꿔 본다.
  async start(network, onStage) {
    this.close();
    const { signal } = this.session;
    await whenVisible();
    const { leaves } = this;
    const graphics = await hasGraphicsChip();

    // 큰 신경망은 그래픽 칩 없이는 너무 느려서 쓰지 않는다
    const plans = [["light", "wasm"]];
    if (graphics) plans.unshift(["light", "webgpu"]);
    if (graphics && network === "strong") plans.unshift(["strong", "webgpu"]);

    // 도중에 껐거나 다른 앱에 다녀왔다. 그때 생긴 문제는 신경망 탓이 아니니 다른 것으로 바꾸지 않는다.
    const interrupted = () => signal.aborted || this.leaves > leaves;
    let problem;
    for (const [name, backend] of plans) {
      try {
        await this.load(name, backend, onStage, signal);
        if (this.backend === backend) return;
        if (interrupted()) throw new EngineLost();
      } catch (error) {
        if (interrupted()) throw new EngineLost();
        if (error instanceof DownloadError) throw error;
        console.warn(error);
        problem = error;
        this.dispose();
        await forget(name);
      }
    }
    if (!this.client) throw problem;
  }

  async load(network, backend, onStage, signal) {
    if (signal.aborted) throw new EngineLost();
    this.dispose();
    const file = await download(network, (ratio) => onStage({ stage: "download", ratio }), signal);
    if (signal.aborted) throw new EngineLost();

    onStage({ stage: "prepare" });
    const client = new KataGoEngineClient();
    this.client = client;
    this.requested = backend;
    await this.waitFor(client.initFromBuffer(addressOf(network), file, backend));
    if (signal.aborted) throw new EngineLost();

    this.network = network;
    this.backend = client.getEngineInfo().backend;
    // 그래픽 칩 연결이 끊기면 katago-web은 CPU로 바꿔 신경망을 다시 읽는다. CPU는 너무 느리므로
    // 그 낌새가 보이면 끈다. 부른 쪽에서 start를 다시 부르면 그래픽 칩으로 이어 간다.
    client.onLoadProgress(() => { if (this.client === client) this.close(); });
    await this.takeExam();
  }

  // 그래픽 칩에 따라서는 오류 없이 틀린 값을 내기도 한다. 그러면 멀쩡한 수가 모두 악수로 보이므로 미리 거른다.
  async takeExam() {
    const { lead } = await this.read(newPosition(), BLACK, { rules: "chinese", komi: EXAM.komi }, QUICK);
    if (!(lead > EXAM.least && lead < EXAM.most)) throw new Error(`계산이 맞지 않아요: ${lead}`);
  }

  // 국면 하나를 읽는다. 돌려주는 모양은 judge.js의 설명과 같다.
  // owners를 켜면 어느 자리가 누구 땅이 될지도 알려 준다: 361개. 1이면 흑 땅, -1이면 백 땅
  async read(position, color, rules, visits, { owners = false } = {}) {
    const { client, network, requested, leaves } = this;
    if (!client) throw new EngineLost();
    try {
      const answer = await this.waitFor(client.analyze({
        ...engineInput(position, color, rules),
        modelUrl: addressOf(network),
        backend: requested,
        visits,
        maxTimeMs: TIME_LIMIT,
        topK: 20,
        analysisPvLen: 11,
        // 땅은 수를 읽어 가며 본 것을 평균한 값으로 받는다. 첫눈에 본 땅만으로는 싸우는 돌의 생사를 잘못 알기도 한다.
        // ownershipMode로 부탁하면 큰 신경망에서는 첫눈에 본 땅만 주므로, 후보마다 땅을 달라고 해서 평균까지 받는다.
        ownershipMode: "none",
        includeMovesOwnership: owners,
        reportDuringSearchEveryMs: NEVER,
      }));
      const reading = toReading(answer, color);
      return owners ? { ...reading, owners: answer.ownership } : reading;
    } catch (error) {
      if (error?.canceled || this.leaves > leaves) throw new EngineLost();
      throw error;
    }
  }

  async waitFor(answer) {
    this.waiting = answer;
    try {
      return await answer;
    } finally {
      if (this.waiting === answer) this.waiting = null;
    }
  }

  // 엔진을 끄고 메모리를 돌려준다. 켜거나 읽던 중이었으면 그 일은 EngineLost로 끝난다.
  close() {
    this.session.abort();
    this.session = new AbortController();
    this.dispose();
  }

  dispose() {
    this.client?.dispose();
    this.client = null;
  }
}
