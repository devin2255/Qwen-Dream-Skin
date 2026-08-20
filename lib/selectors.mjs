import spec from "../assets/selectors.json" with { type: "json" };

export { spec as selectorSpec };

export function buildProbeExpression(selectorSpec = spec) {
  const lines = [];
  for (const surface of selectorSpec.surfaces) {
    for (const [name, selector] of Object.entries(surface.markers)) {
      const key = `${surface.id}.${name}`;
      lines.push(`${JSON.stringify(key)}: Boolean(document.querySelector(${JSON.stringify(selector)}))`);
    }
  }
  return `(() => {
  const markers = {
    ${lines.join(",\n    ")}
  };
  return {
    href: location.href,
    title: document.title,
    markers,
    viewport: { w: innerWidth, h: innerHeight },
  };
})()`;
}

export function matchSurface(probe, selectorSpec = spec) {
  const markers = probe?.markers || {};
  for (const surface of selectorSpec.surfaces) {
    const hit = Object.keys(surface.markers).some((name) => markers[`${surface.id}.${name}`] || markers[name]);
    if (hit) return surface.id;
  }
  return null;
}
