import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  parseCommunityApplyUri,
  parseCommunityMetadata,
  COMMUNITY_API_ORIGIN,
} from "../lib/community.mjs";

describe("parseCommunityApplyUri", () => {
  it("accepts the canonical DreamSkin one-click link", () => {
    assert.equal(
      parseCommunityApplyUri("dreamskin://apply?version=ver_abc12345"),
      "ver_abc12345",
    );
    assert.equal(
      parseCommunityApplyUri("qwenwork-dream-skin://apply?version=ver_deadbeef"),
      "ver_deadbeef",
    );
  });

  it("rejects any other URI", () => {
    assert.throws(() => parseCommunityApplyUri("https://evil.example/apply?version=ver_abc12345"), /canonical/);
    assert.throws(() => parseCommunityApplyUri("dreamskin://apply?version=VER_ABC"), /canonical/);
  });
});

describe("parseCommunityMetadata", () => {
  const versionId = "ver_abc12345";
  const base = {
    id: versionId,
    applyCompatible: true,
    themeId: "rose-garden",
    name: "玫瑰园",
    authorDisplayName: "Studio",
    license: "MIT",
    version: "1.2.3",
    packageSha256: "ab".repeat(32),
    packageBytes: 4096,
  };

  it("accepts apply-compatible metadata from api.dreamskin.cc", () => {
    const parsed = parseCommunityMetadata(JSON.stringify(base), versionId);
    assert.equal(parsed.packageSha256, base.packageSha256);
    assert.equal(parsed.themeId, "rose-garden");
    assert.equal(COMMUNITY_API_ORIGIN, "https://api.dreamskin.cc");
  });

  it("rejects a checksum that is not a lowercase sha256", () => {
    assert.throws(
      () => parseCommunityMetadata(JSON.stringify({ ...base, packageSha256: "ZZ".repeat(32) }), versionId),
      /SHA-256/,
    );
  });

  it("rejects a pack that is not marked apply-compatible", () => {
    assert.throws(
      () => parseCommunityMetadata(JSON.stringify({ ...base, applyCompatible: false }), versionId),
      /apply-compatible/,
    );
  });
});
