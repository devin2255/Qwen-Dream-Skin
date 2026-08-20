import crypto from "node:crypto";

export const COMMUNITY_API_ORIGIN = "https://api.dreamskin.cc";
export const MAX_METADATA_BYTES = 64 * 1024;

const VERSION_ID = /^ver_[a-z0-9]{8,64}$/;
const APPLY_URI = /^(?:dreamskin|qwenwork-dream-skin):\/\/apply\/?\?version=(ver_[a-z0-9]{8,64})$/;
const SHA256 = /^[a-f0-9]{64}$/;
const SEMVER = /^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$/;

export function parseCommunityApplyUri(uri) {
  const match = String(uri || "").trim().match(APPLY_URI);
  if (!match) {
    throw new Error("Only a canonical dreamskin://apply?version=ver_... link is accepted");
  }
  return match[1];
}

function requireString(object, name) {
  if (typeof object[name] !== "string") {
    throw new Error(`Community theme metadata is missing the exact ${name} field`);
  }
  return object[name];
}

function assertDisplayText(value, name, max) {
  if (typeof value !== "string") {
    throw new Error(`Community theme metadata contains an invalid ${name} field`);
  }
  const trimmed = value.trim();
  if (value !== trimmed || trimmed.length < 1 || trimmed.length > max || /[\u0000-\u001f\u007f-\u009f]/.test(value)) {
    throw new Error(`Community theme metadata contains an invalid ${name} field`);
  }
  return value;
}

export function parseCommunityMetadata(json, expectedVersionId) {
  if (!VERSION_ID.test(expectedVersionId)) {
    throw new Error("The expected community theme version id is invalid");
  }
  const text = String(json || "");
  const byteLength = Buffer.byteLength(text, "utf8");
  if (byteLength < 1 || byteLength > MAX_METADATA_BYTES) {
    throw new Error("Community theme metadata is empty or exceeds the 64 KiB limit");
  }
  const trimmed = text.trim();
  if (!trimmed.startsWith("{") || !trimmed.endsWith("}")) {
    throw new Error("Community theme metadata must be a JSON object");
  }
  let metadata;
  try {
    metadata = JSON.parse(text);
  } catch {
    throw new Error("Community theme metadata is not valid JSON");
  }
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) {
    throw new Error("Community theme metadata must be a JSON object");
  }
  const id = requireString(metadata, "id");
  if (id !== expectedVersionId) {
    throw new Error("Community theme metadata does not match the requested version id");
  }
  if (metadata.applyCompatible !== true) {
    throw new Error("Community theme metadata does not mark this version as apply-compatible");
  }
  const sha256 = requireString(metadata, "packageSha256");
  if (!SHA256.test(sha256)) {
    throw new Error("Community theme metadata contains an invalid SHA-256 value");
  }
  const version = requireString(metadata, "version");
  if (!SEMVER.test(version)) {
    throw new Error("Community theme metadata contains an invalid semantic version");
  }
  const packageBytes = metadata.packageBytes;
  if (!Number.isInteger(packageBytes) || packageBytes < 1 || packageBytes > 32 * 1024 * 1024) {
    throw new Error("Community theme package size must be between 1 byte and 32 MiB");
  }
  return {
    id,
    applyCompatible: true,
    themeId: assertDisplayText(metadata.themeId, "themeId", 80),
    name: assertDisplayText(metadata.name, "name", 120),
    authorDisplayName: assertDisplayText(metadata.authorDisplayName, "authorDisplayName", 120),
    license: assertDisplayText(metadata.license, "license", 80),
    version,
    packageSha256: sha256,
    packageBytes,
    metadataUri: `${COMMUNITY_API_ORIGIN}/v1/themes/${id}`,
    downloadUri: `${COMMUNITY_API_ORIGIN}/v1/themes/${id}/download`,
  };
}

export async function fetchCommunityTheme(uri, io = fetch) {
  const versionId = parseCommunityApplyUri(uri);
  const metadataUri = `${COMMUNITY_API_ORIGIN}/v1/themes/${versionId}`;
  const metaResponse = await io(metadataUri, { redirect: "error" });
  if (!metaResponse.ok) throw new Error(`Community theme metadata HTTP ${metaResponse.status}`);
  const parsed = parseCommunityMetadata(await metaResponse.text(), versionId);
  const packResponse = await io(parsed.downloadUri, { redirect: "error" });
  if (!packResponse.ok) throw new Error(`Community theme download HTTP ${packResponse.status}`);
  const buffer = Buffer.from(await packResponse.arrayBuffer());
  if (buffer.length !== parsed.packageBytes) {
    throw new Error("Theme ZIP byte count does not match the approved package identity");
  }
  const sha = crypto.createHash("sha256").update(buffer).digest("hex");
  if (sha !== parsed.packageSha256) {
    throw new Error("Theme ZIP SHA-256 does not match the approved package identity");
  }
  return { ...parsed, buffer };
}
