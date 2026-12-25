// ‘최근 기보’ 목록. 기보를 열어 두지 않았을 때 보인다. 기보를 누르면 다시 열고, ×를 누르면 지운다.

import { playersText, readKifu } from "./kifu.js";
import { listGames, removeGame } from "./library.js";

const PROGRESS = { none: "분석 전", part: "분석하다 멈춤", done: "분석 완료" };

const element = (id) => document.getElementById(id);

let openGame; // app.js가 알려 주는 함수. 기보를 연다

export function setUpRecent(callbacks) {
  ({ openGame } = callbacks);
}

// 보관함에서 다시 꺼내 목록을 새로 그린다. 꺼낸 기보들을 돌려준다. 모양은 library.js의 설명
export async function refreshRecent() {
  const games = await listGames();
  element("games").replaceChildren(...games.map(makeRow));
  element("recent").hidden = games.length === 0;
  return games;
}

function makeRow(game) {
  const { title, details } = gameTexts(game);
  const row = element("game-row").content.firstElementChild.cloneNode(true);
  row.querySelector("span").textContent = title;
  row.querySelector("small").textContent = details;
  const [open, remove] = row.querySelectorAll("button");
  open.addEventListener("click", () => openGame(game));
  remove.setAttribute("aria-label", `${title} 지우기`);
  remove.addEventListener("click", async () => {
    if (!confirm(`${title}\n\n이 기보와 분석을 목록에서 지울까요? 원래 기보 파일은 그대로 남아요.`)) return;
    await removeGame(game.id);
    refreshRecent();
  });
  return row;
}

// 목록의 한 줄에 적을 글. 두 사람의 이름을 모르면 파일 이름을 적는다.
export function gameTexts({ name, bytes, progress }) {
  const kifu = readKifu(bytes);
  const named = kifu.black.name || kifu.white.name;
  const players = playersText(kifu).map((text) => text.replaceAll(" ", "\u00a0")); // 이름 가운데서 줄이 바뀌지 않게
  return {
    title: named ? players.join(" · ") : name,
    details: [kifu.date, `${kifu.moves.length}수`, kifu.result, PROGRESS[progress]].filter(Boolean).join(" · "),
  };
}
