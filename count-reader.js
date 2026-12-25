// 계가할 장면을 그때그때 읽는다.
//
// 분석하면 모든 장면의 땅을 함께 읽어 두므로(review.js) 분석한 기보에서는 할 일이 없다. 아직 분석하지 않은 장면과,
// 계가가 생기기 전에 분석해서 땅이 없는 장면만 여기서 읽는다. 한 번 켠 엔진은 계가를 끌 때까지 켜 두어, 다음 장면은 금방 읽는다.
// 분석하는 중에는 엔진을 분석이 쓰고 있으므로 이것을 쓰지 않고 review.js의 wish로 부탁한다.

import { toLand } from "./count.js";
import { EngineLost, isDownloaded } from "./engine.js";
import { QUICK } from "./judge.js";

const MAX_LOST = 3; // 엔진이 잇달아 이만큼 멈추면 포기한다

// 신경망이 이 기기에 없는데 내려받아도 된다는 말을 듣지 못했다는 뜻
export class NotDownloaded extends Error {}

export class CountReader {
  job = null;       // 지금 하는 일 { review, number }. 쉬고 있으면 null
  stage = null;     // "download" | "prepare" | "read". 쉬고 있으면 null
  downloaded = 0;   // 신경망을 내려받은 비율. 0~1
  network = null;   // 켜 둔 엔진에 부탁한 신경망. 엔진을 켜지 않았으면 null
  pause = 1000;     // 엔진이 멈추면 이만큼 쉬었다가 다시 켠다(밀리초)

  constructor(engine) {
    this.engine = engine;
  }

  // review의 number수 국면을 읽어 lands에 넣는다. 읽는 동안 다른 장면으로 넘어가면 job.number를 바꾸면 된다.
  // 읽던 것만 마저 읽고 그 장면으로 건너뛰므로, 빠르게 넘겨도 밀리지 않는다.
  //   network      쓸 신경망
  //   mayDownload  신경망이 이 기기에 없으면 내려받아도 되는지. 안 되는데 없으면 NotDownloaded를 던진다
  //   onChange     stage가 바뀔 때마다 부른다
  //   onRead       땅을 하나 읽어 넣을 때마다 부른다
  // 더 할 수 없는 문제가 생기면 오류를 던진다.
  async read(review, number, { network, mayDownload, onChange, onRead }) {
    const job = { review, number };
    this.job = job;
    const isMine = () => this.job === job; // 그만두면 거짓이 된다
    const change = (stage) => {
      if (!isMine()) return;
      this.stage = stage;
      onChange();
    };
    let lost = 0;
    try {
      while (isMine() && !review.lands[job.number]) {
        try {
          if (this.network !== network) await this.start(network, mayDownload, change, isMine);
          if (!isMine()) return;
          change("read");
          const { number: now } = job;
          const answer = await this.engine.read(review.positions[now], review.colorAt(now), review.rules, QUICK, { owners: true });
          if (!isMine()) return;
          review.lands[now] = toLand(answer);
          lost = 0;
          onRead();
        } catch (error) {
          if (!isMine()) return;
          this.network = null; // 다음에는 엔진부터 다시 켠다
          if (!(error instanceof EngineLost) || ++lost >= MAX_LOST) {
            this.engine.close();
            throw error;
          }
          await new Promise((resolve) => setTimeout(resolve, this.pause));
        }
      }
    } finally {
      if (isMine()) {
        this.job = null;
        this.stage = null;
        onChange();
      }
    }
  }

  async start(network, mayDownload, change, isMine) {
    if (!mayDownload && !(await isDownloaded(network))) throw new NotDownloaded();
    if (!isMine()) return;
    this.downloaded = 0;
    change("prepare");
    await this.engine.start(network, ({ stage, ratio }) => {
      if (stage === "download" && isMine()) this.downloaded = ratio;
      change(stage);
    });
    if (isMine()) this.network = network;
  }

  // 하던 일을 그만두고 엔진을 끈다. 분석이 쓰고 있는 엔진은 건드리지 않는다.
  close() {
    if (this.job || this.network) this.engine.close();
    this.job = null;
    this.stage = null;
    this.network = null;
  }
}
