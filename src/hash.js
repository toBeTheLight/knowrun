import crypto from "node:crypto";
import fs from "node:fs";

export function hashFile(filePath) {
  const buf = fs.readFileSync(filePath);
  return crypto.createHash("sha256").update(buf).digest("hex");
}

export function hashesEqual(a, b) {
  const keys = new Set([...Object.keys(a || {}), ...Object.keys(b || {})]);
  for (const key of keys) {
    if ((a || {})[key] !== (b || {})[key]) return false;
  }
  return true;
}
