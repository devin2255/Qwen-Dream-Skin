import fs from "node:fs";
import path from "node:path";

export const TRAY_MENU = [
  "status",
  "changeBackground",
  "importZip",
  "saveCurrent",
  "applyLink",
  "themes",
  "openThemes",
  "gallery",
  "appearance",
  "pause",
  "restore",
  "exit",
];
export const TRAY_LABELS = {
  themes: "已保存的主题",
  changeBackground: "更换背景图…",
  importZip: "导入主题 ZIP…",
  saveCurrent: "保存当前主题…",
  applyLink: "粘贴 DreamSkin 一键链接…",
  openThemes: "打开主题文件夹",
  gallery: "打开 DreamSkin 画廊",
  appearance: "外观",
  appearanceAuto: "跟随官方",
  appearanceLight: "浅色",
  appearanceDark: "暗色",
  pause: "暂停皮肤",
  resume: "恢复皮肤",
  restore: "一键还原（关闭千问办公）",
  restoreConfirm: "会停止注入器并关闭千问办公。请之后从官方图标重开（不会带调试口）。",
  exit: "退出托盘",
  emptyThemes: "没有可用主题",
  savePrompt: "给这套主题起个名字：",
  applyPrompt: "粘贴 dreamskin://apply?version=ver_… 链接：",
};

export function stateRoot(env = process.env) {
  const base = env.LOCALAPPDATA || env.HOME || process.cwd();
  return path.join(base, "QwenWorkDreamSkin");
}

export function stateFile(env = process.env) {
  return path.join(stateRoot(env), "state.json");
}

export function parseState(raw) {
  if (!raw || typeof raw !== "object") throw new Error("Missing state");
  if (raw.schemaVersion !== 1) throw new Error("Unsupported state schema");
  const port = Number(raw.port);
  if (!Number.isInteger(port) || port < 1024 || port > 65535) {
    throw new Error("Invalid port in state");
  }
  const optionalPid = (value, label) => {
    if (value == null || value === "") return null;
    const pid = Number(value);
    if (!Number.isInteger(pid) || pid <= 0) throw new Error(`Invalid ${label}`);
    return pid;
  };
  return {
    schemaVersion: 1,
    port,
    injectorPid: optionalPid(raw.injectorPid, "injectorPid"),
    qwenworkPid: optionalPid(raw.qwenworkPid, "qwenworkPid"),
    trayPid: optionalPid(raw.trayPid, "trayPid"),
    exe: String(raw.exe || ""),
    themeDir: String(raw.themeDir || ""),
    themeId: String(raw.themeId || ""),
    appearance: raw.appearance === "light" || raw.appearance === "dark" ? raw.appearance : "auto",
    paused: Boolean(raw.paused),
    startedAt: raw.startedAt ? String(raw.startedAt) : null,
  };
}

export function serializeState(state) {
  return `${JSON.stringify(parseState(state), null, 2)}\n`;
}

export function readStateFile(filePath = stateFile()) {
  try {
    return parseState(JSON.parse(fs.readFileSync(filePath, "utf8")));
  } catch {
    return null;
  }
}

export function writeStateFile(state, filePath = stateFile()) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, serializeState(state), "utf8");
}

export function clearStateFile(filePath = stateFile()) {
  try {
    fs.unlinkSync(filePath);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
}

export function planRestore({ state, processes, portOpen }) {
  const ours = Boolean(state) || Boolean(portOpen);
  if (!ours) {
    return {
      action: "noop",
      stopPids: [],
      clearState: false,
      startProcess: false,
    };
  }
  const stopPids = [];
  if (state?.injectorPid) stopPids.push(state.injectorPid);
  for (const proc of processes || []) {
    const pid = Number(proc.pid);
    if (Number.isInteger(pid) && pid > 0 && !stopPids.includes(pid)) stopPids.push(pid);
  }
  return {
    action: "restore",
    stopPids,
    clearState: true,
    startProcess: false,
  };
}

export function formatTrayStatus(state, themeName) {
  if (state?.paused) return "状态：已暂停";
  if (state?.themeId) {
    const name = themeName || state.themeId;
    return `状态：${name} 已启用`;
  }
  return "状态：皮肤未启用";
}
