import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { classifyTarget, selectTargets } from "../lib/targets.mjs";

const ws = "ws://127.0.0.1:9335/devtools/page/abc";

function target(overrides) {
  return {
    id: "t1",
    type: "other",
    title: "千问",
    url: "https://www.qianwen.com/desktop-pages/launcher?biz_id=ai_qwen",
    webSocketDebuggerUrl: ws,
    ...overrides,
  };
}

describe("classifyTarget", () => {
  it("accepts launcher other target on qianwen.com", () => {
    const result = classifyTarget(target());
    assert.equal(result.ok, true);
    assert.equal(result.reason, "candidate");
  });

  it("accepts page type on qianwen.com", () => {
    const result = classifyTarget(target({ type: "page" }));
    assert.equal(result.ok, true);
  });

  it("accepts chrome://newtab/ pages so Quark-masked qianwen.com can be probed", () => {
    const result = classifyTarget(target({
      type: "page",
      url: "chrome://newtab/",
    }));
    assert.equal(result.ok, true);
    assert.equal(result.reason, "masked-newtab");
  });

  it("rejects other chrome:// pages", () => {
    const result = classifyTarget(target({
      type: "page",
      url: "chrome://ai-desktop-plugin/screenshot/",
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

  it("rejects non-qianwen https pages", () => {
    const result = classifyTarget(target({
      type: "page",
      url: "https://www.example.com/",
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
  it("returns only qianwen candidates from a mixed list", () => {
    const list = [
      target({ id: "launcher" }),
      target({ id: "home", type: "page", url: "chrome://newtab/" }),
      target({ id: "shot", type: "page", url: "chrome://ai-desktop-plugin/screenshot/" }),
      target({ id: "sw", type: "service_worker", url: "chrome-extension://x/sw.js" }),
    ];
    const selected = selectTargets(list);
    assert.deepEqual(selected.map((item) => item.id), ["launcher", "home"]);
  });
});
