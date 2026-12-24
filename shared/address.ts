export interface Address {
  name: string | null;
  address: string;
}

/** Split "Ada Lovelace <ada@example.com>" into its name and address. */
export function parseAddress(value: string): Address {
  const match = /^\s*(?:"?(.*?)"?\s*)?<([^<>]+)>\s*$/.exec(value);
  if (!match) return { name: null, address: value.trim() };
  return { name: match[1]?.trim() || null, address: (match[2] as string).trim() };
}

export function domainOf(address: string): string {
  return address.slice(address.lastIndexOf("@") + 1).toLowerCase();
}
