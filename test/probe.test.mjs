import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { interpretProbe } from "../lib/probe.mjs";

describe("interpretProbe", () => {
  it("accepts a launcher with any stable marker", () => {
    const result = interpretProbe({
      href: "https://www.qianwen.com/desktop-pages/launcher?biz_id=ai_qwen",
      markers: {
        bodyRoot: true,
        pageWrapper: false,
        inputWrap: true,
        textbox: true,
      },
    });
    assert.equal(result.ok, true);
    assert.equal(result.surface, "launcher");
  });

  it("accepts the desktop homepage whose CDP url is masked as newtab", () => {
    const result = interpretProbe({
      href: "https://www.qianwen.com/",
      markers: {
        "chat.sidebar": true,
        "chat.leftPanel": false,
      },
    });
    assert.equal(result.ok, true);
    assert.equal(result.surface, "chat");
  });

  it("accepts the full chat page by unique layout ids", () => {
    const result = interpretProbe({
      href: "https://www.qianwen.com/chat",
      markers: {
        bodyRoot: false,
        pageWrapper: false,
        inputWrap: false,
        textbox: true,
        mainArea: true,
        chatContent: true,
        sidebar: true,
      },
    });
    assert.equal(result.ok, true);
    assert.equal(result.surface, "chat");
  });

  it("rejects a qianwen page that only has a generic textbox", () => {
    const result = interpretProbe({
      href: "https://www.qianwen.com/download",
      markers: {
        textbox: true,
      },
    });
    assert.equal(result.ok, false);
    assert.equal(result.reason, "no-stable-markers");
  });

  it("rejects qianwen url with no stable markers", () => {
    const result = interpretProbe({
      href: "https://www.qianwen.com/desktop-pages/launcher",
      markers: {
        bodyRoot: false,
        pageWrapper: false,
        inputWrap: false,
        textbox: false,
      },
    });
    assert.equal(result.ok, false);
    assert.equal(result.reason, "no-stable-markers");
  });

  it("rejects a document that is not on qianwen.com", () => {
    const result = interpretProbe({
      href: "chrome://newtab/",
      markers: {
        bodyRoot: true,
        pageWrapper: true,
        inputWrap: true,
        textbox: true,
      },
    });
    assert.equal(result.ok, false);
    assert.equal(result.reason, "wrong-host");
  });
});
