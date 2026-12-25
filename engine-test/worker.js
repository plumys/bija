// 엔진이 실제로 돌게 될 곳(Worker)에서 기능을 하나씩 검사한다.

// 그래픽 칩에 "숫자 1024개를 두 배로" 계산을 맡기고 답이 맞는지 본다.
async function checkWebGPU() {
  if (!navigator.gpu) return { ok: false, detail: "이 브라우저에 WebGPU가 없음" };
  const adapter = await navigator.gpu.requestAdapter();
  if (!adapter) return { ok: false, detail: "쓸 수 있는 그래픽 칩을 찾지 못함" };
  const device = await adapter.requestDevice();

  const count = 1024;
  const input = Float32Array.from({ length: count }, (_, i) => i);
  const work = device.createBuffer({
    size: input.byteLength,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC,
  });
  const output = device.createBuffer({
    size: input.byteLength,
    usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
  });
  device.queue.writeBuffer(work, 0, input);

  const pipeline = await device.createComputePipelineAsync({
    layout: "auto",
    compute: {
      module: device.createShaderModule({
        code: `
          @group(0) @binding(0) var<storage, read_write> data: array<f32>;
          @compute @workgroup_size(64)
          fn main(@builtin(global_invocation_id) id: vec3u) {
            data[id.x] = data[id.x] * 2.0;
          }`,
      }),
      entryPoint: "main",
    },
  });
  const commands = device.createCommandEncoder();
  const pass = commands.beginComputePass();
  pass.setPipeline(pipeline);
  pass.setBindGroup(0, device.createBindGroup({
    layout: pipeline.getBindGroupLayout(0),
    entries: [{ binding: 0, resource: { buffer: work } }],
  }));
  pass.dispatchWorkgroups(count / 64);
  pass.end();
  commands.copyBufferToBuffer(work, 0, output, 0, input.byteLength);
  device.queue.submit([commands.finish()]);

  await output.mapAsync(GPUMapMode.READ);
  const answer = new Float32Array(output.getMappedRange());
  const ok = answer.every((value, i) => value === i * 2);

  const megabytes = (bytes) => Math.round(bytes / 1024 / 1024) + "MB";
  const info = adapter.info || {};
  const detail = [
    ok ? "계산 결과 맞음" : "계산 결과가 틀림",
    [info.vendor, info.architecture].filter(Boolean).join(" ") || "칩 이름 비공개",
    "한 번에 다루는 크기 " + megabytes(adapter.limits.maxStorageBufferBindingSize),
    "반정밀도(f16) " + (adapter.features.has("shader-f16") ? "됨" : "안 됨"),
  ].join(" · ");
  device.destroy();
  return { ok, detail };
}

function checkJSPI() {
  const ok = typeof WebAssembly.Suspending === "function"
    && typeof WebAssembly.promising === "function";
  return { ok, detail: ok ? "있음" : "없음" };
}

function checkThreads() {
  if (!self.crossOriginIsolated) return { ok: false, detail: "보안 설정(격리)이 켜지지 않음" };
  const memory = new WebAssembly.Memory({ initial: 1, maximum: 2, shared: true });
  const ok = memory.buffer instanceof SharedArrayBuffer;
  return { ok, detail: `브라우저가 알려 준 일꾼 수 ${navigator.hardwareConcurrency ?? "비공개"}` };
}

function checkSIMD() {
  // SIMD 명령이 하나 들어 있는 아주 작은 프로그램을 읽을 수 있는지 본다.
  const tinyProgram = new Uint8Array([
    0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0,
    10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11,
  ]);
  const ok = WebAssembly.validate(tinyProgram);
  return { ok, detail: ok ? "있음" : "없음" };
}

const checks = {
  webgpu: checkWebGPU,
  jspi: checkJSPI,
  threads: checkThreads,
  simd: checkSIMD,
};

for (const [id, check] of Object.entries(checks)) {
  let result;
  try {
    result = await check();
  } catch (error) {
    result = { ok: false, detail: "오류: " + (error?.message ?? error) };
  }
  postMessage({ id, ...result });
}
postMessage({ done: true });
