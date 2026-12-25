// npm에 공개된 katago-web을 브라우저에서 바로 쓸 수 있는 파일로 묶는다.
// 사용법: cd tools && npm ci && npm run build-engine
import { build } from "esbuild";
import fs from "node:fs";
import path from "node:path";

const here = import.meta.dirname;
const modules = path.join(here, "node_modules");
const out = path.join(here, "..", "engine");
const source = path.join(modules, "katago-web", "dist");

// 원본은 CPU용 파일을 사이트 맨 위 주소(/tfjs/)에서 찾는다.
// 우리 사이트는 /bija/ 아래에 있으므로 worker.js 옆에서 찾게 바꾼다.
const findFilesNextToWorker = {
  name: "find-files-next-to-worker",
  setup(builder) {
    builder.onLoad({ filter: /katago-web[\\/]dist[\\/]utils[\\/]browserWorker\.js$/ }, (args) => {
      const code = fs.readFileSync(args.path, "utf8");
      const start = code.indexOf("export function publicUrl");
      if (start < 0) throw new Error("katago-web의 publicUrl을 찾지 못했어요");
      return {
        contents: code.slice(0, start)
          + "export function publicUrl(path) { return new URL(path, import.meta.url).href; }\n",
        loader: "js",
      };
    });
  },
};

const result = await build({
  entryPoints: {
    worker: path.join(source, "worker", "worker.js"),
    client: path.join(source, "worker", "client.js"),
  },
  outdir: out,
  bundle: true,
  format: "esm",
  minify: true,
  target: "es2022",
  external: ["crypto"],
  legalComments: "none",
  plugins: [findFilesNextToWorker],
  metafile: true,
  absWorkingDir: here,
});

fs.mkdirSync(path.join(out, "tfjs"), { recursive: true });
const wasmFolder = path.join(modules, "@tensorflow", "tfjs-backend-wasm", "dist");
for (const file of fs.readdirSync(wasmFolder).filter((name) => name.endsWith(".wasm"))) {
  fs.copyFileSync(path.join(wasmFolder, file), path.join(out, "tfjs", file));
  fs.chmodSync(path.join(out, "tfjs", file), 0o644); // 원본에 붙은 실행 권한은 필요 없다
}

// 실제로 묶인 프로그램들의 라이선스를 한 파일에 모은다.
// 라이선스 파일이 빠진 패키지 가운데 직접 확인한 것. 출처: 소스 맨 위의 저작권 표시
const MIT = fs.readFileSync(path.join(modules, "katago-web", "LICENSE"), "utf8");
const CHECKED = {
  "@tensorflow/tfjs-layers": "일부는 Apache License 2.0(전문은 이 파일 맨 끝), 일부는 MIT License:\n\n"
    + MIT.replace(/^Copyright .*$/m, "Copyright 2018 Google LLC").trim(),
  "seedrandom": MIT.replace(/^Copyright .*$/m, "Copyright 2019 David Bau.").trim(),
};
function missing(info) {
  if (CHECKED[info.name]) return CHECKED[info.name];
  throw new Error(`${info.name}의 라이선스 전문을 찾지 못했어요. 직접 확인해 주세요.`);
}
const packages = new Set();
for (const input of Object.keys(result.metafile.inputs)) {
  if (input.startsWith("(disabled)")) continue; // 이름만 있고 실제로는 빠진 파일
  const match = input.match(/.*node_modules\/((?:@[^/]+\/)?[^/]+)\//);
  if (match) packages.add(match[0]);
}
const extra = fs.readFileSync(path.join(here, "extra-notices.txt"), "utf8");
const apache = fs.readFileSync(path.join(modules, "flatbuffers", "LICENSE"), "utf8").trim();
const sections = [...packages].sort().map((folder) => {
  const info = JSON.parse(fs.readFileSync(path.join(here, folder, "package.json"), "utf8"));
  const file = fs.readdirSync(path.join(here, folder)).find((name) => /^licen[sc]e/i.test(name));
  const text = file
    ? fs.readFileSync(path.join(here, folder, file), "utf8").trim()
    : info.license === "Apache-2.0"
      ? "(전문은 이 파일 맨 끝의 Apache License 2.0)"
      : missing(info);
  console.log(info.name, info.version, info.license, file ?? "파일 없음");
  return `${info.name} ${info.version} (${info.license})\n\n${text}`;
});
fs.writeFileSync(
  path.join(out, "THIRD_PARTY_NOTICES.txt"),
  [extra.trim(), ...sections, "Apache License 2.0 전문\n\n" + apache].join("\n\n" + "=".repeat(70) + "\n\n") + "\n",
);
