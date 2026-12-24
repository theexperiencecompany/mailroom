import { cloudflare } from "./cloudflare.ts";
import { resend } from "./resend.ts";
import { ses } from "./ses.ts";
import type { ProviderAdapter } from "./types.ts";

/** To add a provider, write its adapter file and add it to this line. */
export const PROVIDERS: readonly ProviderAdapter[] = [resend, cloudflare, ses];

export function providerById(id: string): ProviderAdapter {
  const adapter = PROVIDERS.find((candidate) => candidate.id === id);
  if (!adapter) throw new Error(`No provider is registered as "${id}"`);
  return adapter;
}
