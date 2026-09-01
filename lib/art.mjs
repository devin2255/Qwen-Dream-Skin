function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function rgbToHsl({ r, g, b }) {
  const values = [r, g, b].map((value) => value / 255);
  const max = Math.max(...values);
  const min = Math.min(...values);
  const lightness = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l: lightness };
  const delta = max - min;
  const saturation = lightness > 0.5 ? delta / (2 - max - min) : delta / (max + min);
  let hue;
  if (max === values[0]) hue = (values[1] - values[2]) / delta + (values[1] < values[2] ? 6 : 0);
  else if (max === values[1]) hue = (values[2] - values[0]) / delta + 2;
  else hue = (values[0] - values[1]) / delta + 4;
  return { h: hue * 60, s: saturation, l: lightness };
}

export function analyzeRgba({ width, height, data }) {
  const w = Number(width);
  const h = Number(height);
  if (!Number.isInteger(w) || !Number.isInteger(h) || w < 1 || h < 1) {
    throw new Error("Image has invalid dimensions");
  }
  if (!data || data.length < w * h * 4) {
    throw new Error("Image has no visible pixels");
  }
  const samples = new Array(w * h);
  const bins = Array.from({ length: 24 }, () => ({ weight: 0, r: 0, g: 0, b: 0 }));
  let lightTotal = 0;
  let count = 0;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const offset = (y * w + x) * 4;
      if (data[offset + 3] < 32) continue;
      const rgb = { r: data[offset], g: data[offset + 1], b: data[offset + 2] };
      const light = (0.2126 * rgb.r + 0.7152 * rgb.g + 0.0722 * rgb.b) / 255;
      const hsl = rgbToHsl(rgb);
      samples[y * w + x] = { light, saturation: hsl.s };
      lightTotal += light;
      count += 1;
      if (hsl.s >= 0.16 && hsl.l >= 0.16 && hsl.l <= 0.86) {
        const bin = bins[Math.min(23, Math.floor(hsl.h / 15))];
        const weight = hsl.s * (1 - Math.abs(hsl.l - 0.52) * 0.85);
        bin.weight += weight;
        bin.r += rgb.r * weight;
        bin.g += rgb.g * weight;
        bin.b += rgb.b * weight;
      }
    }
  }
  if (!count) throw new Error("Image has no visible pixels");
  const brightness = lightTotal / count;
  const information = (start, end) => {
    let total = 0;
    let totalSquared = 0;
    let edges = 0;
    let edgeCount = 0;
    let pixels = 0;
    for (let y = 0; y < h; y += 1) {
      for (let x = start; x < end; x += 1) {
        const sample = samples[y * w + x];
        if (!sample) continue;
        total += sample.light;
        totalSquared += sample.light * sample.light;
        pixels += 1;
        const previous = x > start ? samples[y * w + x - 1] : null;
        const above = y > 0 ? samples[(y - 1) * w + x] : null;
        if (previous) {
          edges += Math.abs(sample.light - previous.light);
          edgeCount += 1;
        }
        if (above) {
          edges += Math.abs(sample.light - above.light);
          edgeCount += 1;
        }
      }
    }
    const mean = pixels ? total / pixels : 0;
    const variance = pixels ? Math.max(0, totalSquared / pixels - mean * mean) : 1;
    return Math.sqrt(variance) * 0.58 + (edgeCount ? edges / edgeCount : 1) * 0.42;
  };
  const zoneWidth = Math.max(1, Math.floor(w * 0.38));
  const leftInformation = information(0, zoneWidth);
  const rightInformation = information(w - zoneWidth, w);
  let safeArea = "center";
  if (leftInformation < rightInformation * 0.86) safeArea = "left";
  else if (rightInformation < leftInformation * 0.86) safeArea = "right";

  let saliencyTotal = 0;
  let saliencyX = 0;
  let saliencyY = 0;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const sample = samples[y * w + x];
      if (!sample) continue;
      const previous = x > 0 ? samples[y * w + x - 1] : null;
      const above = y > 0 ? samples[(y - 1) * w + x] : null;
      const edge = (previous ? Math.abs(sample.light - previous.light) : 0)
        + (above ? Math.abs(sample.light - above.light) : 0);
      const weight = 0.01 + Math.abs(sample.light - brightness) * 0.48
        + sample.saturation * 0.34 + edge * 0.28;
      saliencyTotal += weight;
      saliencyX += ((x + 0.5) / w) * weight;
      saliencyY += ((y + 0.5) / h) * weight;
    }
  }
  let focusX = saliencyTotal ? saliencyX / saliencyTotal : 0.5;
  let focusY = saliencyTotal ? saliencyY / saliencyTotal : 0.5;
  if (safeArea === "left") focusX = Math.max(0.64, focusX);
  if (safeArea === "right") focusX = Math.min(0.36, focusX);
  focusX = clamp(focusX, 0.12, 0.88);
  focusY = clamp(focusY, 0.18, 0.82);
  const ratio = w / h;
  return {
    width: w,
    height: h,
    ratio,
    wide: ratio >= 1.75,
    aspect: ratio >= 2.25 ? "ultrawide" : ratio >= 1.45 ? "wide"
      : ratio >= 1.08 ? "landscape" : ratio >= 0.9 ? "square" : "portrait",
    brightness,
    shell: brightness >= 0.58 ? "light" : "dark",
    safeArea,
    focusX,
    focusY,
    taskMode: ratio >= 2.25 ? "banner" : "ambient",
  };
}

function percent(value) {
  const n = clamp(Number.isFinite(Number(value)) ? Number(value) : 0.5, 0, 1) * 100;
  const rounded = Math.round(n * 100) / 100;
  return `${String(rounded).replace(/\.0+$/, "")}%`;
}

export function layoutFromArt(art = {}) {
  const safeArea = ["left", "right", "center", "none"].includes(art.safeArea) ? art.safeArea : "center";
  const focusY = clamp(Number(art.focusY), 0, 1);
  const y = Number.isFinite(focusY) ? focusY : 0.5;
  let backgroundPosition = `${percent(Number.isFinite(Number(art.focusX)) ? art.focusX : 0.5)} ${percent(y)}`;
  if (safeArea === "left") backgroundPosition = `100% ${percent(y)}`;
  if (safeArea === "right") backgroundPosition = `0% ${percent(y)}`;
  const tone = art.shell === "light" || art.tone === "light" ? "light" : "dark";
  const overlay = Number.isFinite(Number(art.overlay))
    ? clamp(Number(art.overlay), 0, 1)
    : 0;
  return {
    backgroundPosition,
    backgroundSize: "cover",
    tone,
    overlay,
    safeArea,
    taskMode: art.taskMode === "banner" || art.taskMode === "off" || art.taskMode === "full"
      ? art.taskMode
      : "ambient",
  };
}

export function resolveAppearance(raw = {}) {
  if (raw.appearance === "light" || raw.appearance === "dark") return raw.appearance;
  return "auto";
}

export function resolveArt(raw = {}, inferred = null) {
  const explicitSafe = raw.art?.safeArea;
  const safeArea = explicitSafe && explicitSafe !== "auto"
    ? explicitSafe
    : inferred?.safeArea || "center";
  const focusX = Number.isFinite(Number(raw.art?.focusX))
    ? Number(raw.art.focusX)
    : inferred?.focusX;
  const focusY = Number.isFinite(Number(raw.art?.focusY))
    ? Number(raw.art.focusY)
    : inferred?.focusY;
  const overlay = Number.isFinite(Number(raw.effects?.backgroundOverlay))
    ? Number(raw.effects.backgroundOverlay)
    : 0;
  return {
    ...layoutFromArt({
      safeArea,
      focusX,
      focusY,
      overlay,
      taskMode: raw.art?.taskMode || inferred?.taskMode,
    }),
    appearance: resolveAppearance(raw),
  };
}
