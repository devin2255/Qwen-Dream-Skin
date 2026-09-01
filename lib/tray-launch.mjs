import path from "node:path";

function psSingleQuote(value) {
  return `'${String(value).replace(/'/g, "''")}'`;
}

export function trayLaunchSpec({ root, nodeExe, env = process.env } = {}) {
  if (!root || !nodeExe) {
    throw new Error("Tray launch requires the install root and node.exe");
  }
  const tray = path.join(root, "scripts", "tray.ps1");
  const argumentList = [
    "-STA",
    "-NoProfile",
    "-ExecutionPolicy",
    "RemoteSigned",
    "-File",
    tray,
  ].map(psSingleQuote).join(",");
  return {
    file: "powershell.exe",
    args: [
      "-NoProfile",
      "-Command",
      `Start-Process -FilePath 'powershell.exe' -ArgumentList @(${argumentList}) -WindowStyle Hidden`,
    ],
    env: { ...env, QWENWORK_NODE: nodeExe },
    wait: true,
    timeout: 20000,
    windowsHide: true,
    stdio: "ignore",
  };
}
