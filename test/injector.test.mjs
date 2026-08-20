import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parseArgs } from "../lib/injector.mjs";

describe("parseArgs", () => {
  it("defaults to watch on port 9335", () => {
    const options = parseArgs([]);
    assert.equal(options.mode, "watch");
    assert.equal(options.port, 9335);
  });

  it("accepts --once and a custom port", () => {
    const options = parseArgs(["--once", "--port", "9222"]);
    assert.equal(options.mode, "once");
    assert.equal(options.port, 9222);
  });

  it("accepts --theme-dir", () => {
    const options = parseArgs(["--theme-dir", "D:\\\\temp\\\\my-theme"]);
    assert.match(options.themeDir, /my-theme$/);
  });
});
