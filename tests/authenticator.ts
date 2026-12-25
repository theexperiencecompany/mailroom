import { createHash, generateKeyPairSync, randomBytes, sign } from "node:crypto";
import type { AuthenticationResponseJSON, RegistrationResponseJSON } from "@simplewebauthn/server";
import { isoCBOR } from "@simplewebauthn/server/helpers";

const PRESENT_AND_VERIFIED = 0x05;
const WITH_CREDENTIAL = 0x40;
const base64 = (bytes: Uint8Array | string) => Buffer.from(bytes).toString("base64url");
const sha256 = (value: Uint8Array | string) => createHash("sha256").update(value).digest();
const counted = (value: number, size: number) => {
  const bytes = Buffer.alloc(size);
  bytes.writeUIntBE(value, 0, size);
  return bytes;
};

/** A finger on a Mac, in software: it answers with real signatures, for one website. */
export function authenticator(origin: string, flags = PRESENT_AND_VERIFIED) {
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const id = randomBytes(16);
  const site = sha256(new URL(origin).hostname);
  let used = 0;
  const client = (type: string, challenge: string) =>
    Buffer.from(JSON.stringify({ type, challenge, origin, crossOrigin: false }));

  return {
    register(challenge: string): RegistrationResponseJSON {
      const { x = "", y = "" } = publicKey.export({ format: "jwk" });
      const key = isoCBOR.encode(
        new Map<number, number | Uint8Array>([
          [1, 2],
          [3, -7],
          [-1, 1],
          [-2, new Uint8Array(Buffer.from(x, "base64url"))],
          [-3, new Uint8Array(Buffer.from(y, "base64url"))],
        ]),
      );
      const authData = Buffer.concat([
        site,
        counted(flags | WITH_CREDENTIAL, 1),
        counted(used, 4),
        Buffer.alloc(16),
        counted(id.length, 2),
        id,
        key,
      ]);
      const attestation = isoCBOR.encode(
        new Map<string, unknown>([
          ["fmt", "none"],
          ["attStmt", new Map()],
          ["authData", new Uint8Array(authData)],
        ]) as Parameters<typeof isoCBOR.encode>[0],
      );
      return {
        id: base64(id),
        rawId: base64(id),
        type: "public-key",
        clientExtensionResults: {},
        response: {
          clientDataJSON: base64(client("webauthn.create", challenge)),
          attestationObject: base64(attestation),
        },
      };
    },
    approve(challenge: string): AuthenticationResponseJSON {
      used += 1;
      const authData = Buffer.concat([site, counted(flags, 1), counted(used, 4)]);
      const said = client("webauthn.get", challenge);
      const signature = sign("sha256", Buffer.concat([authData, sha256(said)]), privateKey);
      return {
        id: base64(id),
        rawId: base64(id),
        type: "public-key",
        clientExtensionResults: {},
        response: {
          clientDataJSON: base64(said),
          authenticatorData: base64(authData),
          signature: base64(signature),
        },
      };
    },
  };
}
