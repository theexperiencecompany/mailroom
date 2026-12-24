import { execFileSync, spawnSync } from "node:child_process";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Credentials } from "./providers/types.ts";

const SERVICE = "mailroom";
const ACCOUNT = "master-key";
const NOT_FOUND = 44;

/** Seals provider credentials with AES-256-GCM. What reaches the database is useless without the key. */
export class Vault {
  readonly #key: Buffer;

  constructor(key: Buffer) {
    if (key.length !== 32) throw new Error("The vault key must be 32 bytes");
    this.#key = key;
  }

  seal(credentials: Credentials): Uint8Array {
    const nonce = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", this.#key, nonce);
    const body = Buffer.concat([
      cipher.update(JSON.stringify(credentials), "utf8"),
      cipher.final(),
    ]);
    return Buffer.concat([nonce, cipher.getAuthTag(), body]);
  }

  open(sealed: Uint8Array): Credentials {
    const bytes = Buffer.from(sealed);
    const decipher = createDecipheriv("aes-256-gcm", this.#key, bytes.subarray(0, 12));
    decipher.setAuthTag(bytes.subarray(12, 28));
    const body = Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]);
    return JSON.parse(body.toString("utf8")) as Credentials;
  }
}

/**
 * Load the master key, creating it on first run. macOS keeps it in the Keychain, apart from the
 * data. Elsewhere it is a file only you can read.
 */
export const masterKey = (folder: string): Buffer =>
  process.platform === "darwin" ? keychainKey() : fileKey(join(folder, "master.key"));

export function fileKey(path: string): Buffer {
  try {
    writeFileSync(path, randomBytes(32).toString("base64"), { mode: 0o600, flag: "wx" });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
  }
  return Buffer.from(readFileSync(path, "utf8"), "base64");
}

function keychainKey(): Buffer {
  const found = spawnSync(
    "security",
    ["find-generic-password", "-s", SERVICE, "-a", ACCOUNT, "-w"],
    { encoding: "utf8" },
  );
  if (found.status === 0) return Buffer.from(found.stdout.trim(), "base64");
  if (found.status !== NOT_FOUND) {
    throw new Error(`Could not read the Mailroom key from your Keychain: ${found.stderr.trim()}`);
  }
  const key = randomBytes(32);
  // Interactive mode keeps the key off the command line, where other processes could read it.
  execFileSync("security", ["-i"], {
    input: `add-generic-password -s ${SERVICE} -a ${ACCOUNT} -w ${key.toString("base64")}\n`,
    stdio: ["pipe", "ignore", "inherit"],
  });
  return key;
}
