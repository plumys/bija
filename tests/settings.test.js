import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_LIMITS, DEFAULT_VISITS, LEVELS } from "../judge.js";
import { STEPS, changeLimit, choices, parseSettings } from "../settings.js";

test("기준 하나만 바꾸면 나머지는 그대로다", () => {
  assert.deepEqual(changeLimit(DEFAULT_LIMITS, "mistake", 4), { slip: 2, mistake: 4, blunder: 10, good: 2 });
});

test("순서가 뒤집히면 이웃한 기준을 밀어 준다", () => {
  assert.deepEqual(changeLimit(DEFAULT_LIMITS, "slip", 10), { slip: 10, mistake: 12, blunder: 15, good: 2 });
  assert.deepEqual(changeLimit(DEFAULT_LIMITS, "blunder", 1.5), { slip: 0.5, mistake: 1, blunder: 1.5, good: 2 });
});

test("좋은 수의 기준은 나머지를 건드리지 않고 따로 바꾼다", () => {
  assert.deepEqual(changeLimit(DEFAULT_LIMITS, "good", 20), { ...DEFAULT_LIMITS, good: 20 });
  assert.equal(choices("good").includes(0.5), false, "반집은 엔진도 헷갈리는 차이다");
});

test("어떤 기준을 어떻게 골라도 아쉬운 수 < 악수 < 큰 악수다", () => {
  for (const name of ["slip", "mistake", "blunder"]) {
    for (const value of choices(name)) {
      const limits = changeLimit(DEFAULT_LIMITS, name, value);
      assert.equal(limits[name], value);
      assert.ok(limits.slip < limits.mistake && limits.mistake < limits.blunder, JSON.stringify(limits));
      for (const key of Object.keys(limits)) assert.ok(choices(key).includes(limits[key]));
    }
  }
  assert.equal(choices("slip").length, STEPS.length - 2);
});

test("저장된 설정을 읽고, 망가진 값은 기본값으로 바꾼다", () => {
  const standard = { network: "strong", visits: DEFAULT_VISITS, limits: DEFAULT_LIMITS };
  assert.deepEqual(parseSettings(null), standard);
  assert.deepEqual(parseSettings("{망가짐"), standard);
  assert.deepEqual(parseSettings('{"limits":{"slip":5,"mistake":3,"blunder":10}}'), standard);
  assert.deepEqual(parseSettings('{"limits":{"slip":"2","mistake":5,"blunder":10},"network":"?"}'), standard);
  assert.deepEqual(parseSettings('{"network":"light","limits":{"slip":1,"mistake":3,"blunder":7}}'), { network: "light", visits: DEFAULT_VISITS, limits: { slip: 1, mistake: 3, blunder: 7, good: 2 } }, "좋은 수의 기준과 횟수가 생기기 전에 저장한 것");
  assert.deepEqual(parseSettings('{"visits":800,"limits":{"slip":2,"mistake":5,"blunder":10,"good":3}}'), { ...standard, visits: 800, limits: { ...DEFAULT_LIMITS, good: 3 } });
  assert.deepEqual(parseSettings('{"visits":7,"limits":{"slip":5,"mistake":3,"blunder":10,"good":4}}'), { ...standard, limits: { ...DEFAULT_LIMITS, good: 4 } }, "망가진 것만 바꾼다");
  assert.ok(LEVELS.includes(DEFAULT_VISITS));
});
