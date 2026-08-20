import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { analyzeRgba, layoutFromArt } from "../lib/art.mjs";

function fillRgba(width, height, pixel) {
  const data = Buffer.alloc(width * height * 4);
  for (let i = 0; i < width * height; i += 1) {
    data[i * 4] = pixel.r;
    data[i * 4 + 1] = pixel.g;
    data[i * 4 + 2] = pixel.b;
    data[i * 4 + 3] = pixel.a ?? 255;
  }
  return data;
}

function checkerRight(width, height) {
  const data = Buffer.alloc(width * height * 4);
  const mid = Math.floor(width / 2);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * 4;
      let r = 210;
      let g = 200;
      let b = 205;
      if (x >= mid) {
        const on = (x + y) % 2 === 0;
        r = on ? 20 : 240;
        g = on ? 10 : 80;
        b = on ? 40 : 20;
      }
      data[i] = r;
      data[i + 1] = g;
      data[i + 2] = b;
      data[i + 3] = 255;
    }
  }
  return data;
}

describe("analyzeRgba", () => {
  it("treats a bright near-white image as a light shell", () => {
    const profile = analyzeRgba({
      width: 32,
      height: 18,
      data: fillRgba(32, 18, { r: 248, g: 246, b: 244 }),
    });
    assert.equal(profile.shell, "light");
    assert.ok(profile.brightness >= 0.58);
    assert.equal(profile.wide, true);
  });

  it("puts the safe area on the quieter side", () => {
    const profile = analyzeRgba({
      width: 40,
      height: 24,
      data: checkerRight(40, 24),
    });
    assert.equal(profile.safeArea, "left");
    assert.ok(profile.focusX >= 0.64);
  });
});

describe("layoutFromArt", () => {
  it("pins cover to the right when the native chrome sits on the left", () => {
    const layout = layoutFromArt({
      safeArea: "left",
      focusX: 0.72,
      focusY: 0.45,
      shell: "light",
    });
    assert.equal(layout.backgroundPosition, "100% 45%");
    assert.equal(layout.tone, "light");
    assert.equal(layout.overlay, 0.04);
  });

  it("keeps an explicit safeArea over the inferred one", () => {
    const layout = layoutFromArt({
      safeArea: "right",
      focusX: 0.2,
      focusY: 0.5,
      shell: "dark",
    });
    assert.equal(layout.backgroundPosition, "0% 50%");
    assert.equal(layout.tone, "dark");
  });
});
