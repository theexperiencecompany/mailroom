import {
  type AuthenticationResponseJSON,
  generateAuthenticationOptions,
  generateRegistrationOptions,
  type RegistrationResponseJSON,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from "@simplewebauthn/server";
import type { Db } from "../db/open.ts";

const MINUTES_TO_ANSWER = 5;

interface Stored {
  id: string;
  public_key: Uint8Array<ArrayBuffer>;
  counter: number;
}

export class PasskeyError extends Error {}

/** A wrong website, key or challenge throws; it is refused like any answer that does not verify. */
async function checked<T extends { verified: boolean }>(
  answer: Promise<T>,
): Promise<T & { verified: true }> {
  const result = await answer.catch(() => null);
  if (!result?.verified) throw new PasskeyError("That passkey could not be checked.");
  return result as T & { verified: true };
}

/**
 * Proves a person is there, with their finger or face. Mailroom has no login, so without this
 * anything that can reach it, an agent included, could press Send.
 *
 * Every question is good for one answer and names what it approves, so an answer given for one
 * broadcast cannot send another.
 */
export class Passkeys {
  readonly #db: Db;
  readonly #origin: string;
  readonly #asked = new Map<string, { challenge: string; until: number }>();

  constructor(db: Db, origin: string) {
    this.#db = db;
    this.#origin = origin;
  }

  get #host() {
    return new URL(this.#origin).hostname;
  }

  #stored = () => this.#db.prepare("SELECT * FROM passkeys").all() as unknown as Stored[];

  exists = () => this.#stored().length > 0;

  #remember(purpose: string, challenge: string) {
    this.#asked.set(purpose, { challenge, until: Date.now() + MINUTES_TO_ANSWER * 60_000 });
  }

  /** The challenge a purpose was asked with. Taking it uses it up, whatever the answer is worth. */
  #take(purpose: string): string {
    const asked = this.#asked.get(purpose);
    this.#asked.delete(purpose);
    if (!asked || asked.until < Date.now())
      throw new PasskeyError("That took too long. Try again.");
    return asked.challenge;
  }

  async askToRegister() {
    const options = await generateRegistrationOptions({
      rpName: "Mailroom",
      rpID: this.#host,
      userName: "Mailroom",
      attestationType: "none",
      authenticatorSelection: { residentKey: "preferred", userVerification: "required" },
    });
    this.#remember("register", options.challenge);
    return options;
  }

  /** Keep the first passkey. Another can only be added by whoever can use this one. */
  async register(answer: RegistrationResponseJSON): Promise<void> {
    if (this.exists()) throw new PasskeyError("Touch ID is already set up.");
    const { registrationInfo } = await checked(
      verifyRegistrationResponse({
        response: answer,
        expectedChallenge: this.#take("register"),
        expectedOrigin: this.#origin,
        expectedRPID: this.#host,
        requireUserVerification: true,
      }),
    );
    const { id, publicKey, counter } = registrationInfo.credential;
    this.#db
      .prepare("INSERT INTO passkeys VALUES (?, ?, ?, ?)")
      .run(id, publicKey, counter, Date.now());
  }

  async askFor(purpose: string) {
    const keys = this.#stored();
    if (keys.length === 0) throw new PasskeyError("Set up Touch ID first.");
    const options = await generateAuthenticationOptions({
      rpID: this.#host,
      allowCredentials: keys.map(({ id }) => ({ id })),
      userVerification: "required",
    });
    this.#remember(purpose, options.challenge);
    return options;
  }

  /** Return only if the person approved exactly this purpose. */
  async approve(purpose: string, answer: AuthenticationResponseJSON): Promise<void> {
    const expectedChallenge = this.#take(purpose);
    const key = this.#stored().find(({ id }) => id === answer.id);
    if (!key) throw new PasskeyError("That passkey is not one of Mailroom's.");
    const { authenticationInfo } = await checked(
      verifyAuthenticationResponse({
        response: answer,
        expectedChallenge,
        expectedOrigin: this.#origin,
        expectedRPID: this.#host,
        credential: { id: key.id, publicKey: key.public_key, counter: key.counter },
        requireUserVerification: true,
      }),
    );
    this.#db
      .prepare("UPDATE passkeys SET counter = ? WHERE id = ?")
      .run(authenticationInfo.newCounter, key.id);
  }
}
