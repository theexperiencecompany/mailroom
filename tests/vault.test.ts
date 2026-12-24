import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { fileKey, Vault } from "../server/vault.ts";

const secret = { apiKey: "re_not_a_real_key" };

test("opens what it sealed, and the sealed bytes do not contain the key", () => {
  const vault = new Vault(randomBytes(32));
  const sealed = vault.seal(secret);
  expect(vault.open(sealed)).toEqual(secret);
  expect(Buffer.from(sealed).toString("latin1")).not.toContain("re_not");
  expect(vault.seal(secret)).not.toEqual(sealed);
});

test("refuses a different key and altered bytes", () => {
  const vault = new Vault(randomBytes(32));
  const sealed = vault.seal(secret);
  expect(() => new Vault(randomBytes(32)).open(sealed)).toThrow();
  sealed[sealed.length - 1] = (sealed.at(-1) as number) ^ 1;
  expect(() => vault.open(sealed)).toThrow();
});

test("a key file is made once, only its owner can read it, and a damaged one is refused", () => {
  const folder = mkdtempSync(join(tmpdir(), "mailroom-"));
  const path = join(folder, "master.key");
  try {
    const key = fileKey(path);
    expect(key).toHaveLength(32);
    expect(fileKey(path)).toEqual(key);
    if (process.platform !== "win32") expect(statSync(path).mode & 0o777).toBe(0o600);
    writeFileSync(path, "cut sho");
    expect(() => new Vault(fileKey(path))).toThrow("32 bytes");
  } finally {
    rmSync(folder, { recursive: true });
  }
});
