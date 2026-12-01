import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ko } from "../../lib/i18n/ko.ts";
import { clampSpeed, scaledDuration, speedButtons, speedLabel, speedNote, speedText, speedValue } from "./speed.ts";

describe("speed helpers", () => {
  it("normalizes 1× to null and clamps typed speeds to 0.25–8", () => {
    assert.equal(speedValue(null), null);
    assert.equal(speedValue(1), null);
    assert.equal(speedValue(1.0000001), null);
    assert.equal(speedValue(2), 2);
    assert.equal(clampSpeed(0.1), 0.25);
    assert.equal(clampSpeed(12), 8);
    assert.equal(clampSpeed(1), null);
    assert.equal(clampSpeed(1.256), 1.26);
    assert.equal(clampSpeed(0.75), 0.75);
  });

  it("formats labels and scales durations", () => {
    assert.equal(speedText(2), "2");
    assert.equal(speedText(0.25), "0.25");
    assert.equal(speedLabel(1.5), "1.5×");
    assert.equal(scaledDuration(10, null), 10);
    assert.equal(scaledDuration(10, 2), 5);
    assert.equal(scaledDuration(10, 0.5), 20);
  });

  it("presses exactly one button among presets and custom", () => {
    const normal = speedButtons(null, false);
    assert.equal(normal.customPressed, false);
    assert.deepEqual(
      normal.presets.filter((p) => p.pressed).map((p) => p.value),
      [1],
    );

    const fast = speedButtons(2, false);
    assert.equal(fast.customPressed, false);
    assert.deepEqual(
      fast.presets.filter((p) => p.pressed).map((p) => p.value),
      [2],
    );

    const custom = speedButtons(1.25, false);
    assert.equal(custom.customPressed, true);
    assert.equal(custom.start, 1.25);
    assert.equal(custom.presets.some((p) => p.pressed), false);

    const typing = speedButtons(null, true);
    assert.equal(typing.customPressed, true);
    assert.equal(typing.start, 1);
    assert.equal(typing.presets.some((p) => p.pressed), false);
  });

  it("describes normal and changed speed notes", () => {
    assert.equal(speedNote(ko, null, "00:10.000", true), ko.exportPanel.speedNormal);
    assert.match(speedNote(ko, 2, "00:05.000", true), /2×.*00:05\.000/);
    assert.equal(speedNote(ko, 2, "00:05.000", false), ko.exportPanel.speedChanged("2", "00:05.000"));
  });
});
