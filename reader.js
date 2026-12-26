// 분석과 따로, 지금 필요한 국면을 그때그때 읽는다. 계가와 질문하기가 쓴다.
//
// 읽을 것이 있으면 저마다 부탁(wish)을 내놓는다. 화면이 바뀌면 부탁도 바뀌므로, 읽기 직전에 무엇을 읽을지 물어본다.
// 그래서 빠르게 넘겨도 밀리지 않는다. 부탁은 이렇게 생겼다.
//   position, color, rules, visits  읽을 국면과 그때 둘 색, 규칙, 수읽기 횟수
//   network                         쓸 신경망
//   onAnswer                        읽은 결과를 받을 함수. 땅(owners)도 들어 있다
//
// 한 번 켠 엔진은 close를 부를 때까지 켜 두어 다음 것은 금방 읽는다. 분석하는 중에는 엔진을 분석이 쓰고 있으므로
// 이것을 쓰지 않고, 분석이 사이사이에 읽어 준다(review.js의 nextWish).

import { EngineLost, isDownloaded } from "./engine.js";

const MAX_LOST = 3; // 엔진이 잇달아 이만큼 멈추면 포기한다

// 신경망이 이 기기에 없는데 내려받아도 된다는 말을 듣지 못했다는 뜻. network는 그 신경망
export class NotDownloaded extends Error {
  constructor(network) {
    super();
    this.network = network;
  }
}

export class Reader {
  job = null;       // 지금 하는 일. 쉬고 있으면 null
  stage = null;     // "download" | "prepare" | "read". 쉬고 있으면 null
  downloaded = 0;   // 신경망을 내려받은 비율. 0~1
  network = null;   // 켜 둔 엔진에 부탁한 신경망. 엔진을 켜지 않았으면 null
  pause = 1000;     // 엔진이 멈추면 이만큼 쉬었다가 다시 켠다(밀리초)

  constructor(engine) {
    this.engine = engine;
  }

  // 부탁이 없어질 때까지 하나씩 읽는다. 더 할 수 없는 문제가 생기면 오류를 던진다.
  //   nextWish     다음에 읽을 부탁을 알려 주는 함수. 없으면 null
  //   mayDownload  신경망이 이 기기에 없으면 내려받아도 되는지. 안 되는데 없으면 NotDownloaded를 던진다
  //   onChange     stage가 바뀔 때마다 부른다
  async run(nextWish, { mayDownload, onChange }) {
    const job = {};
    this.job = job;
    const isMine = () => this.job === job; // 그만두면 거짓이 된다
    const change = (stage) => {
      if (!isMine()) return;
      this.stage = stage;
      onChange();
    };
    let lost = 0;
    try {
      while (isMine() && nextWish()) {
        try {
          const { network } = nextWish();
          if (this.network !== network) await this.start(network, mayDownload, change, isMine);
          change("read");
          const wish = isMine() && nextWish(); // 엔진을 켜는 사이에 부탁이 바뀌었을 수 있다
          if (!wish || wish.network !== this.network) continue;
          const { position, color, rules, visits, onAnswer } = wish;
          const answer = await this.engine.read(position, color, rules, visits, { owners: true });
          if (!isMine()) return;
          lost = 0;
          onAnswer(answer);
          await new Promise((resolve) => setTimeout(resolve)); // 질문하기는 답을 보고 다음 부탁을 낸다. 그럴 틈을 준다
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
    if (!mayDownload && !(await isDownloaded(network))) throw new NotDownloaded(network);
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
