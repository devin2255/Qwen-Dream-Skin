import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { interpretProbe } from "../lib/probe.mjs";

const MAIN = "file:///D:/software/QwenWorkCN/0.1.8-26081406/resources/app.asar/out/renderer/index.html#windowId=main";

describe("interpretProbe", () => {
  it("accepts the main window when the chat input marker is present", () => {
    const result = interpretProbe({
      href: MAIN,
      markers: {
        "chat.chatInput": true,
        "chat.editor": true,
        "chat.newTask": false,
      },
    });
    assert.equal(result.ok, true);
    assert.equal(result.surface, "chat");
  });

  it("accepts the main window with only the editor class", () => {
    const result = interpretProbe({
      href: MAIN,
      markers: {
        "chat.chatInput": false,
        "chat.editor": true,
        "chat.newTask": false,
      },
    });
    assert.equal(result.ok, true);
    assert.equal(result.surface, "chat");
  });

  it("rejects the main URL with no stable markers", () => {
    const result = interpretProbe({
      href: MAIN,
      markers: {
        "chat.chatInput": false,
        "chat.editor": false,
        "chat.newTask": false,
      },
    });
    assert.equal(result.ok, false);
    assert.equal(result.reason, "no-stable-markers");
  });

  it("rejects the voice overlay even if markers are set", () => {
    const result = interpretProbe({
      href: "file:///D:/software/QwenWorkCN/0.1.8-26081406/resources/app.asar/out/renderer/voice-overlay.html",
      markers: {
        "chat.chatInput": true,
        "chat.editor": true,
      },
    });
    assert.equal(result.ok, false);
    assert.equal(result.reason, "wrong-host");
  });

  it("rejects https pages", () => {
    const result = interpretProbe({
      href: "https://www.qianwen.com/chat",
      markers: {
        "chat.chatInput": true,
      },
    });
    assert.equal(result.ok, false);
    assert.equal(result.reason, "wrong-host");
  });
});
