#!/usr/bin/env node
/**
 * Copies zxing-wasm's reader .wasm into public/zxing/ so the QR scanner loads
 * it from our own origin. By default barcode-detector fetches it from the
 * jsDelivr CDN, which fails with no internet and in the home-screen app.
 *
 * zxing-wasm is resolved from barcode-detector's own folder, so it is the copy
 * barcode-detector was built against, and its SHA-256 is checked against the
 * hash barcode-detector expects. A mismatched .wasm loads but can't read
 * codes, so a mismatch stops the install with an error.
 *
 * Runs on postinstall. Safe to run again: it only writes when the file changed.
 */
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const FILE = "zxing_reader.wasm";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const target = path.join(root, "public", "zxing", FILE);

const fromRoot = createRequire(path.join(root, "package.json"));
const fromDetector = createRequire(fromRoot.resolve("barcode-detector"));
const source = fromDetector.resolve(`zxing-wasm/reader/${FILE}`);
const { ZXING_WASM_SHA256, ZXING_WASM_VERSION } = await import("barcode-detector/ponyfill");

const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");

const wasm = await readFile(source);
if (sha256(wasm) !== ZXING_WASM_SHA256) {
  throw new Error(
    `${source} does not match the zxing-wasm ${ZXING_WASM_VERSION} that barcode-detector expects ` +
      `(sha256 ${ZXING_WASM_SHA256}). Reinstall so both packages agree.`,
  );
}

const existing = await readFile(target).catch(() => null);
const label = `public/zxing/${FILE} (zxing-wasm ${ZXING_WASM_VERSION}, ${Math.round(wasm.length / 1024)} KB)`;
if (existing && sha256(existing) === ZXING_WASM_SHA256) {
  console.log(`copy-zxing-wasm: ${label} is up to date`);
} else {
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, wasm);
  console.log(`copy-zxing-wasm: wrote ${label}`);
}
