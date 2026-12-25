// 기보 파일을 읽는다. SGF와 타이젬 GIB를 지원한다.
// 어떤 파일이든 아래와 같은 한 가지 모양(기보)으로 바꿔서 돌려준다.
//
//   black, white   { name, rank }  이름과 급수. 없으면 빈 글자
//   komi           덤(숫자). 적혀 있지 않으면 null
//   rules          "korean" | "japanese" | "chinese" | 그 밖의 글자. 모르면 null
//   result         결과(사람이 읽는 글). 모르면 빈 글자
//   date           둔 날. "2026-12-25"처럼 적혀 있다. 모르면 빈 글자
//   setup          처음부터 놓여 있는 돌(접바둑 등) [{ x, y, color }]
//   moves          둔 수 [{ x, y, color }]. 한 수 쉬기는 { pass: true, color }
//   firstColor     먼저 두는 색
//
// GIB는 공식 설명서가 없다. 각 항목의 뜻은 Sabaki(MIT)와 web-katrain(MIT)이
// 해석하는 방식을 참고했다.

import { BLACK, SIZE, WHITE, newPosition, opponent, passMove, playMove } from "./rules.js";

// 사용자에게 그대로 보여 줘도 되는 오류
export class KifuError extends Error {}

export function readKifu(bytes) {
  const text = decodeText(bytes);
  if (text.includes("\\[GAME") || /^\s*STO\s/m.test(text)) return parseGib(text);
  if (/\(\s*;/.test(text)) return parseSgf(text);
  throw new KifuError("SGF나 GIB 기보가 아닌 것 같아요.");
}

// ───────── 글자 읽기 ─────────

// 요즘 파일은 대부분 UTF-8이지만, 오래된 한국 기보는 EUC-KR로 저장되어 있다.
// 파일에 글자 방식(CA)이 적혀 있으면 그것도 시도한다.
export function decodeText(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes);

  const start = new TextDecoder("windows-1252").decode(bytes.subarray(0, 2000));
  const declared = start.includes("[GIBOKIND=China")
    ? "gb18030" // 중국판 타이젬
    : start.match(/CA\s*\[([^\]]+)\]/)?.[1].trim();
  for (const encoding of ["utf-8", declared, "euc-kr", "gb18030"]) {
    if (!encoding) continue;
    try {
      return new TextDecoder(encoding, { fatal: true }).decode(bytes);
    } catch {
      // 이 방식으로는 읽을 수 없으니 다음 방식을 시도한다
    }
  }
  return new TextDecoder("euc-kr").decode(bytes); // 일부가 깨지더라도 수순은 읽는다
}

// ───────── SGF ─────────

// SGF를 앞에서부터 읽어, 실제로 둔 수순(첫 번째 갈래)의 마디만 순서대로 모은다.
// 마디 하나는 { B: ["pd"], C: ["설명"] } 같은 모양이다.
function readSgfNodes(text) {
  const nodes = [];
  let i = text.search(/\(\s*;/);
  let depth = 0;      // 지금 몇 겹의 괄호 안인지
  let skipFrom = 0;   // 0이 아니면 그 깊이의 괄호가 닫힐 때까지 건너뛴다
  const childSeen = [0]; // 깊이마다 갈래를 이미 하나 읽었는지

  while (i < text.length) {
    const char = text[i];
    if (char === "(") {
      depth++;
      if (childSeen[depth - 1] > 0 && !skipFrom) skipFrom = depth;
      childSeen[depth - 1]++;
      childSeen[depth] = 0;
      i++;
    } else if (char === ")") {
      if (skipFrom === depth) skipFrom = 0;
      depth--;
      i++;
      if (depth === 0) break; // 첫 번째 기보가 끝났다
    } else if (char === ";") {
      if (!skipFrom) nodes.push({});
      i++;
    } else if (/[A-Za-z]/.test(char)) {
      let name = "";
      while (/[A-Za-z]/.test(text[i] ?? "")) name += text[i++];
      name = name.replace(/[a-z]/g, ""); // 옛 형식의 "White"는 W와 같다
      const values = [];
      for (;;) {
        while (/\s/.test(text[i] ?? "")) i++;
        if (text[i] !== "[") break;
        i++;
        let value = "";
        while (i < text.length && text[i] !== "]") {
          if (text[i] === "\\") i++; // \] 처럼 앞에 \가 붙은 글자는 그대로 읽는다
          value += text[i++] ?? "";
        }
        i++;
        values.push(value);
      }
      const node = nodes[nodes.length - 1];
      if (!skipFrom && node && name) (node[name] ??= []).push(...values);
    } else {
      i++;
    }
  }
  return nodes;
}

// "pd" 같은 글자를 { x, y }로 바꾼다.
function sgfPoint(value) {
  const x = value.charCodeAt(0) - 97;
  const y = value.charCodeAt(1) - 97;
  if (value.length !== 2 || !(x >= 0 && x < SIZE && y >= 0 && y < SIZE)) {
    throw new KifuError(`좌표를 읽을 수 없어요: ${value}`);
  }
  return { x, y };
}

// 돌 놓기 목록. "aa:cc"는 두 점을 모서리로 하는 네모 전체라는 뜻이다.
function sgfPoints(values = []) {
  return values.flatMap((value) => {
    const [from, to] = value.trim().split(":").map(sgfPoint);
    if (!to) return [from];
    const points = [];
    for (let y = from.y; y <= to.y; y++) {
      for (let x = from.x; x <= to.x; x++) points.push({ x, y });
    }
    return points;
  });
}

function sgfMove(raw, color) {
  const value = raw.trim();
  if (value === "" || value === "tt") return { pass: true, color };
  return { ...sgfPoint(value), color };
}

function parseSgf(text) {
  const nodes = readSgfNodes(text);
  const root = nodes[0] ?? {};
  // 대국 정보가 두 번째 마디에 적힌 파일도 있어서 전체에서 처음 나온 것을 쓴다
  const info = (name) => nodes.find((node) => node[name])?.[name][0].trim() ?? "";

  const size = root.SZ?.[0].trim() ?? "19";
  if (size !== "19" && size !== "19:19") {
    throw new KifuError(`아직 19줄 바둑만 볼 수 있어요. 이 기보는 ${size}줄이에요.`);
  }

  const setup = [];
  const moves = [];
  let firstColor = null;
  for (const node of nodes) {
    if (node.AB || node.AW || node.AE) {
      if (moves.length > 0 || node.AE) {
        throw new KifuError("도중에 돌을 따로 놓거나 지운 기보는 아직 읽지 못해요.");
      }
      setup.push(...sgfPoints(node.AB).map((point) => ({ ...point, color: BLACK })));
      setup.push(...sgfPoints(node.AW).map((point) => ({ ...point, color: WHITE })));
    }
    if (node.PL && moves.length === 0) {
      firstColor = /^(b|1)/i.test(node.PL[0].trim()) ? BLACK : WHITE;
    }
    if (node.B) moves.push(sgfMove(node.B[0] ?? "", BLACK));
    if (node.W) moves.push(sgfMove(node.W[0] ?? "", WHITE));
  }

  return finish({
    black: { name: info("PB"), rank: info("BR") },
    white: { name: info("PW"), rank: info("WR") },
    komi: readKomi(info("KM")),
    rules: readRules(info("RU")),
    result: readResult(info("RE")),
    date: info("DT"),
    setup,
    moves,
    firstColor,
  });
}

function readKomi(value) {
  if (value === "" || !Number.isFinite(Number(value))) return null;
  let komi = Number(value);
  if (Math.abs(komi) >= 100) komi /= 100;           // 650이나 375로 적는 프로그램이 있다
  if (komi === 3.75 || komi === 3.25) komi *= 2;    // 중국식 단위(자). 1자는 2집이다
  return komi;
}

function readRules(value) {
  if (/^(korean|kr)|한국/i.test(value)) return "korean";
  if (/^(japanese|jp)|일본/i.test(value)) return "japanese";
  if (/^(chinese|cn)|중국/i.test(value)) return "chinese";
  return value || null;
}

// ───────── 타이젬 GIB ─────────

// 타이젬에서 접바둑을 둘 때 놓는 자리. 오른쪽 위, 왼쪽 아래, 왼쪽 위, 오른쪽 아래 순서다.
function handicapPoints(count) {
  const corners = [[15, 3], [3, 15], [3, 3], [15, 15]];
  const sides = [[3, 9], [15, 9], [9, 3], [9, 15]];
  const points = corners.slice(0, Math.min(count, 4));
  if (count >= 6) points.push(...sides.slice(0, count >= 8 ? 4 : 2));
  if (count >= 5 && count % 2 === 1) points.push([9, 9]);
  return points.map(([x, y]) => ({ x, y, color: BLACK }));
}

function parseGib(text) {
  const header = (name) => text.match(new RegExp(`\\\\\\[${name}=([^\\r\\n]*?)\\\\\\]`))?.[1].trim() ?? "";
  const main = "," + header("GAMEINFOMAIN") + ",";
  const tag = "," + header("GAMETAG") + ",";
  const number = (...patterns) => {
    const found = patterns.map(([source, pattern]) => source.match(pattern)?.[1]).find((value) => value !== undefined);
    return found === undefined ? null : Number(found);
  };

  const player = (raw) => {
    const match = raw.match(/^(.*?)\s*\(([^()]*)\)$/);
    return match ? { name: match[1], rank: match[2].trim() } : { name: raw, rank: "" };
  };

  let setup = [];
  const moves = [];
  for (const line of text.split(/\r\n|\n|\r/)) {
    const words = line.trim().split(/\s+/);
    if (words[0] === "INI") {
      const count = Number(words[3]);
      if (count >= 2 && count <= 9) setup = handicapPoints(count);
    } else if (words[0] === "STO" || words[0] === "SKI") {
      const color = { 1: BLACK, 2: WHITE }[words[3]];
      if (words[0] === "SKI") {
        const previous = moves[moves.length - 1]?.color ?? (setup.length > 0 ? BLACK : WHITE);
        moves.push({ pass: true, color: opponent(previous) });
        continue;
      }
      const x = Number(words[4]);
      const y = Number(words[5]);
      const valid = color && [x, y].every((n) => Number.isInteger(n) && n >= 0 && n < SIZE);
      if (!valid) throw new KifuError(`${moves.length + 1}번째 수를 읽을 수 없어요.`);
      moves.push({ x, y, color });
    }
  }

  // GRLT(또는 W)는 이긴 쪽과 방법, ZIPSU(또는 Z)는 집 차이의 10배다.
  const code = number([main, /,\s*GRLT:(\d+)/], [tag, /,\s*W(\d+)/]);
  const margin = number([main, /,\s*ZIPSU:(\d+)/], [tag, /,\s*Z(\d+)/]);
  // 접바둑에서 백이 덤을 받는 약속(DUM)이 따로 있으면 뜻이 분명하지 않아 모른다고 둔다.
  const extra = number([main, /,\s*DUM:(\d+)/], [tag, /,\s*D(\d+)/]);
  const komi = extra ? null : number([main, /,\s*GONGJE:(-?\d+)/], [tag, /,\s*G(-?\d+)/]);
  const [, ...date] = tag.match(/,\s*C(\d+):(\d+):(\d+)/) ?? []; // C2016:03:26 → ["2016", "03", "26"]
  const result = { 0: `B+${margin / 10}`, 1: `W+${margin / 10}`, 3: "B+R", 4: "W+R", 7: "B+T", 8: "W+T" }[code] ?? "";

  return finish({
    black: player(header("GAMEBLACKNAME")),
    white: player(header("GAMEWHITENAME")),
    komi: komi === null ? null : komi / 10,
    rules: "korean", // 파일에는 적혀 있지 않지만 타이젬은 한국룰을 쓴다
    result: readResult(result),
    date: date.join("-"),
    setup,
    moves,
    firstColor: null,
  });
}

// ───────── 함께 쓰는 것 ─────────

function finish(kifu) {
  if (kifu.moves.length === 0 && kifu.setup.length === 0) throw new KifuError("기보에 둔 수가 없어요.");
  const onlyBlackSetup = kifu.setup.some((stone) => stone.color === BLACK)
    && !kifu.setup.some((stone) => stone.color === WHITE);
  return {
    ...kifu,
    firstColor: kifu.moves[0]?.color ?? kifu.firstColor ?? (onlyBlackSetup ? WHITE : BLACK),
  };
}

// "B+2.5"를 "흑 2집 반 승"처럼 바꾼다.
function readResult(value) {
  if (/^(0|draw|jigo)$/i.test(value)) return "무승부";
  if (/^void$/i.test(value)) return "무효";
  const match = value.match(/^([BW])\+(.*)$/i);
  if (!match) return value === "?" ? "" : value;
  const winner = match[1].toUpperCase() === "B" ? "흑" : "백";
  const how = match[2].trim();
  if (/^r/i.test(how)) return `${winner} 불계승`;
  if (/^t/i.test(how)) return `${winner} 시간승`;
  if (/^f/i.test(how)) return `${winner} 반칙승`;
  const points = Number(how);
  if (how === "" || !Number.isFinite(points) || points === 0) return `${winner} 승`;
  return `${winner} ${pointsText(points)} 승`;
}

// 두 사람을 ["흑 홍길동 5단", "백 이름 없음"]처럼 적는다.
export function playersText({ black, white }) {
  const text = ({ name, rank }) => [name, rank].filter(Boolean).join(" ") || "이름 없음";
  return [`흑 ${text(black)}`, `백 ${text(white)}`];
}

// 6.5 → "6집 반", 0.5 → "반집", 3 → "3집"
export function pointsText(points) {
  const whole = Math.floor(points);
  const rest = points - whole;
  if (rest === 0) return `${whole}집`;
  if (rest === 0.5) return whole === 0 ? "반집" : `${whole}집 반`;
  return `${points}집`;
}

// 기보를 처음부터 두어 보며 국면을 한 장씩 쌓는다. positions[n]은 n수까지 둔 국면이다.
// 둘 수 없는 수가 나오면 그 앞까지만 쌓고 problem에 몇 번째 수인지 적는다.
export function buildPositions(kifu) {
  const start = newPosition();
  for (const { x, y, color } of kifu.setup) start.board[y][x] = color;

  const positions = [start];
  for (const [index, move] of kifu.moves.entries()) {
    const before = positions[index];
    if (move.pass) {
      positions.push(passMove(before, move.color));
      continue;
    }
    // 이미 둔 기보이므로 패 규칙으로는 막지 않는다
    const result = playMove({ ...before, ko: null }, move);
    if (!result.ok) return { positions, problem: index + 1 };
    positions.push(result.position);
  }
  return { positions, problem: null };
}
