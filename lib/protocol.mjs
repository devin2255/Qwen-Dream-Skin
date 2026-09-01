import { spawnSync } from "node:child_process";

export const PROTOCOL_SCHEMES = Object.freeze(["dreamskin", "qwenwork-dream-skin"]);

export function protocolHandlerCommand(nodeExe, applyScript) {
  if (!nodeExe || !applyScript) {
    throw new Error("Protocol handler requires node and apply-link.mjs");
  }
  return `"${nodeExe}" "${applyScript}" "%1"`;
}

export function registerDreamSkinProtocol({
  nodeExe,
  applyScript,
  run = spawnSync,
} = {}) {
  const command = protocolHandlerCommand(nodeExe, applyScript);
  for (const scheme of PROTOCOL_SCHEMES) {
    run("reg.exe", ["add", `HKCU\\Software\\Classes\\${scheme}`, "/ve", "/d", "URL:DreamSkin Protocol", "/f"], { windowsHide: true });
    run("reg.exe", ["add", `HKCU\\Software\\Classes\\${scheme}`, "/v", "URL Protocol", "/d", "", "/f"], { windowsHide: true });
    run("reg.exe", ["add", `HKCU\\Software\\Classes\\${scheme}\\shell\\open\\command`, "/ve", "/d", command, "/f"], { windowsHide: true });
  }
  return command;
}

