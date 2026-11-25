import test from "node:test";
import assert from "node:assert/strict";
import { hasPdfHeader, pdfPageFilename, pdfPages } from "../src/lib/pdf-options.ts";

test("recognizes a local PDF header and rejects similar non-PDF signatures", () => {
  const bytes = (value: string) => new TextEncoder().encode(value);
  assert.equal(hasPdfHeader(bytes("%PDF-2.0\r\n")), true);
  assert.equal(hasPdfHeader(bytes("prefix\n%PDF-1.7\n")), true);
  assert.equal(hasPdfHeader(bytes("%PDF-unknown")), false);
  assert.equal(hasPdfHeader(bytes(" ".repeat(1024) + "%PDF-1.7\n")), false);
});

test("selects unique PDF pages in document order and enforces page bounds", () => {
  assert.deepEqual(pdfPages("5, 2-4, 3", 5, 5), [1, 2, 3, 4]);
  assert.deepEqual(pdfPages(" ", 3, 3), [0, 1, 2]);
  for (const value of ["0", "8", "3-2", "1,,2", "a", "-1"]) assert.throws(() => pdfPages(value, 5, 5));
  assert.throws(() => pdfPages("1-5", 5, 4), /4 pages or fewer/);
  assert.throws(() => pdfPages(" ", 5, 4), /4 pages or fewer/);
});

test("uses safe, stable archive entry names", () => {
  assert.equal(pdfPageFilename("../a\\b", 1, "png"), ".._a_b-page-002.png");
  assert.equal(pdfPageFilename(".. ", 12, "pdf"), "document-page-013.pdf");
});

