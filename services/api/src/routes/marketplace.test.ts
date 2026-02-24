import assert from "node:assert/strict";
import test from "node:test";
import { ApiError } from "../lib/errors.js";
import { parseInlineUpload } from "./marketplace.js";

test("parseInlineUpload accepts empty payload for source URI mode", () => {
  const parsed = parseInlineUpload({
    contentType: "image/png",
    maxUploadBytes: 1024
  });

  assert.deepEqual(parsed, {
    assetDataBase64: null,
    contentType: "image/png"
  });
});

test("parseInlineUpload accepts data URI and normalizes payload", () => {
  const parsed = parseInlineUpload({
    fileBase64: "data:image/png;base64, aGVsbG8= ",
    contentType: "image/png",
    maxUploadBytes: 1024
  });

  assert.equal(parsed.contentType, "image/png");
  assert.equal(parsed.assetDataBase64, "aGVsbG8=");
});

test("parseInlineUpload rejects unsupported content type", () => {
  assert.throws(
    () =>
      parseInlineUpload({
        fileBase64: "aGVsbG8=",
        contentType: "application/pdf",
        maxUploadBytes: 1024
      }),
    (error: unknown) => error instanceof ApiError && error.code === "UNSUPPORTED_CONTENT_TYPE"
  );
});

test("parseInlineUpload rejects malformed base64", () => {
  assert.throws(
    () =>
      parseInlineUpload({
        fileBase64: "not-base64!",
        contentType: "image/png",
        maxUploadBytes: 1024
      }),
    (error: unknown) => error instanceof ApiError && error.code === "INVALID_BASE64_PAYLOAD"
  );
});

test("parseInlineUpload rejects oversized payload", () => {
  const payload = Buffer.alloc(64, 7).toString("base64");

  assert.throws(
    () =>
      parseInlineUpload({
        fileBase64: payload,
        contentType: "image/png",
        maxUploadBytes: 10
      }),
    (error: unknown) => error instanceof ApiError && error.code === "UPLOAD_TOO_LARGE"
  );
});
