import {
  type PublicKeyCredentialCreationOptionsJSON,
  type PublicKeyCredentialRequestOptionsJSON,
  startAuthentication,
  startRegistration,
} from "@simplewebauthn/browser";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ApiError, request } from "./api.ts";

/** The browser's own words for "they pressed Cancel" are a paragraph about a specification. */
async function inWords<T>(answer: Promise<T>): Promise<T> {
  try {
    return await answer;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError("passkey", "Touch ID was cancelled, so nothing was done.");
  }
}

/** Remember this person's finger, once. */
export function useTouchIdSetup() {
  const client = useQueryClient();
  return useMutation<void, ApiError>({
    mutationFn: async () => {
      const optionsJSON = await request<PublicKeyCredentialCreationOptionsJSON>(
        "POST",
        "/broadcasts/passkey/ask",
      );
      const answer = await inWords(startRegistration({ optionsJSON }));
      await request("POST", "/broadcasts/passkey", answer);
    },
    onSuccess: () => client.invalidateQueries(),
  });
}

/** Do something that makes email go out. The server asks for a finger first, except in the demo. */
export function useApproved<Body extends object>(path: string) {
  const client = useQueryClient();
  return useMutation<void, ApiError, Body>({
    mutationFn: async (body) => {
      const optionsJSON = await request<PublicKeyCredentialRequestOptionsJSON | null>(
        "POST",
        `${path}/ask`,
        body,
      );
      const answer = optionsJSON ? await inWords(startAuthentication({ optionsJSON })) : undefined;
      await request("POST", path, { ...body, answer });
    },
    onSuccess: () => client.invalidateQueries(),
  });
}
