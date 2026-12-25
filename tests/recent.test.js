// 최근 기보 목록에 적는 글을 확인한다. 실행: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { gameTexts } from "../recent.js";

const game = (text, progress = "none") => ({ name: "2판.sgf", bytes: new TextEncoder().encode(text), progress });

test("이름, 날짜, 수, 결과, 분석한 정도를 적는다", () => {
  const { title, details } = gameTexts(game("(;PB[홍길동]BR[5단]PW[김철수]RE[B+R]DT[2026-12-25];B[pd];W[dp])", "done"));
  assert.equal(title.replaceAll("\u00a0", " "), "흑 홍길동 5단 · 백 김철수");
  assert.deepEqual(title.split(" "), ["흑\u00a0홍길동\u00a05단", "·", "백\u00a0김철수"], "줄은 두 사람 사이에서만 바뀐다");
  assert.equal(details, "2026-12-25 · 2수 · 흑 불계승 · 분석 완료");
});

test("모르는 것은 빼고, 이름이 없으면 파일 이름을 적는다", () => {
  assert.deepEqual(gameTexts(game("(;B[pd];W[dp];B[dd])", "part")), { title: "2판.sgf", details: "3수 · 분석하다 멈춤" });
});
