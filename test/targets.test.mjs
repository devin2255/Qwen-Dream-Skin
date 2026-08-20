import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { classifyTarget, selectTargets, isQwenWorkHref } from "../lib/targets.mjs";

const ws = "ws://127.0.0.1:9335/devtools/page/abc";
const MAIN = "file:///D:/software/QwenWorkCN/0.1.8-26081406/resources/app.asar/out/renderer/index.html#windowId=main";
const VOICE = "file:///D:/software/QwenWorkCN/0.1.8-26081406/resources/app.asar/out/renderer/voice-overlay.html";

function target(overrides) {
  return {
    id: "t1",
    type: "page",
    title: "QwenWorkCN",
    url: MAIN,
    webSocketDebuggerUrl: ws,
    ...overrides,
  };
}

describe("isQwenWorkHref", () => {
  it("accepts the main renderer file URL", () => {
    assert.equal(isQwenWorkHref(MAIN), true);
  });

  it("rejects the voice overlay", () => {
    assert.equal(isQwenWorkHref(VOICE), false);
  });

  it("rejects qianwen.com", () => {
    assert.equal(isQwenWorkHref("https://www.qianwen.com/chat"), false);
  });
});

describe("classifyTarget", () => {
  it("accepts the QwenWork main window", () => {
    const result = classifyTarget(target());
    assert.equal(result.ok, true);
    assert.equal(result.reason, "candidate");
  });

  it("accepts other type for the same main URL", () => {
    const result = classifyTarget(target({ type: "other" }));
    assert.equal(result.ok, true);
  });

  it("rejects chrome:// pages", () => {
    const result = classifyTarget(target({
      type: "page",
      url: "chrome://newtab/",
    }));
    assert.equal(result.ok, false);
    assert.equal(result.reason, "excluded-scheme");
  });

  it("rejects chrome-extension and service workers", () => {
    const extension = classifyTarget(target({
      type: "service_worker",
      url: "chrome-extension://abc/background.js",
    }));
    assert.equal(extension.ok, false);
    assert.match(extension.reason, /excluded-scheme|excluded-type/);
  });

  it("rejects the voice overlay window", () => {
    const result = classifyTarget(target({
      type: "page",
      url: VOICE,
    }));
    assert.equal(result.ok, false);
    assert.equal(result.reason, "wrong-host");
  });

  it("rejects targets without a loopback debugger url", () => {
    const result = classifyTarget(target({
      webSocketDebuggerUrl: "ws://192.168.1.8:9335/devtools/page/abc",
    }));
    assert.equal(result.ok, false);
    assert.equal(result.reason, "debugger-not-loopback");
  });
});

describe("selectTargets", () => {
  it("returns only the QwenWork main window from a mixed list", () => {
    const list = [
      target({ id: "main" }),
      target({ id: "voice", url: VOICE }),
      target({ id: "shot", type: "page", url: "chrome://newtab/" }),
      target({ id: "sw", type: "service_worker", url: "chrome-extension://x/sw.js" }),
    ];
    const selected = selectTargets(list);
    assert.deepEqual(selected.map((item) => item.id), ["main"]);
  });
});
