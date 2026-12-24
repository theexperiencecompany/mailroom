export type ProviderErrorKind =
  /** The credentials are wrong, revoked or expired. */
  | "unauthorized"
  /** The credentials work but are not allowed to read this. */
  | "forbidden"
  | "rate_limited"
  /** Network trouble or the provider is down. */
  | "unavailable"
  /** The provider answered in a shape this version does not understand. */
  | "unexpected";

export class ProviderError extends Error {
  readonly kind: ProviderErrorKind;

  constructor(kind: ProviderErrorKind, message: string) {
    super(message);
    this.name = "ProviderError";
    this.kind = kind;
  }
}
