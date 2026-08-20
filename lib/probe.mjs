import { isQwenWorkHref } from "./targets.mjs";
import { buildProbeExpression, matchSurface, selectorSpec } from "./selectors.mjs";

export const PROBE_EXPRESSION = buildProbeExpression(selectorSpec);

export function interpretProbe(probe) {
  if (!probe || typeof probe !== "object") {
    return { ok: false, reason: "empty-probe" };
  }
  if (!isQwenWorkHref(probe.href)) {
    return { ok: false, reason: "wrong-host" };
  }
  const surface = matchSurface(probe, selectorSpec);
  if (!surface) {
    return { ok: false, reason: "no-stable-markers" };
  }
  return { ok: true, reason: "probed", surface };
}
