import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

// Match common UTF-8 punctuation misread as Windows-1252, or a decoder replacement character.
const damagedText = /\u00e2[\u20ac\u0153\u201a\u2020]|\u00c2[\u0080-\u00bf]|\ufffd/u;
const files = execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" }).split("\0");
for (const file of files.filter(name => /\.(?:[cm]?[jt]sx?|css|md|html|json|sql)$/.test(name))) {
  const source = new TextDecoder("utf-8", { fatal: true }).decode(readFileSync(file));
  assert.ok(!damagedText.test(source), "Damaged text in " + file);
}
console.log("Tracked source text passed the encoding check.");
