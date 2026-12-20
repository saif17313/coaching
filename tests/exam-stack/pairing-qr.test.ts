import test from "node:test";
import assert from "node:assert";
import { createHash } from "node:crypto";
import { encodeQr } from "../../src/lib/qr";
import { pairingQrText } from "../../src/lib/omr/pairing-qr";

function digest(rows: boolean[][]): string {
  return createHash("sha256")
    .update(rows.map((r) => r.map((b) => (b ? "1" : "0")).join("")).join("\n"))
    .digest("hex");
}

test("pairing QR text carries the site and the bare code", () => {
  assert.equal(
    pairingQrText("https://example.com", "ABCD-2345"),
    "omrscanner://pair?site=https%3A%2F%2Fexample.com&code=ABCD2345"
  );
});

// Expected matrices were checked module by module against the Dart `qr`
// package (used by the scanner app) with the same version and mask.
test("QR encoder matches a reference encoder", () => {
  const pair = encodeQr("omrscanner://pair?site=https%3A%2F%2Fexample.com&code=ABCD2345");
  assert.equal(pair.version, 4);
  assert.equal(pair.size, 33);
  assert.equal(pair.mask, 1);
  assert.equal(digest(pair.modules), "40968bef7b13965c856b8646abc2f451be84857694250b8ab583f086fe5381e1");

  const hello = encodeQr("HELLO WORLD");
  assert.equal(hello.version, 1);
  assert.equal(hello.mask, 3);
  assert.equal(digest(hello.modules), "1e387bd8b7a170bfa73b461bab560d96940b4421c42ed9c4d787a62c0a0166fa");
});

test("QR encoder picks a bigger version for longer text and refuses too much", () => {
  assert.equal(encodeQr("x".repeat(200)).version, 10);
  assert.throws(() => encodeQr("x".repeat(300)));
});
