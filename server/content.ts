import type { MessageContent } from "./providers/types.ts";
import type { Workspace } from "./workspace.ts";

/** What an email said. Fetched the first time it is looked at, then kept, since providers drop it. */
export async function readContent(
  { db, engine }: Workspace,
  messageId: number,
): Promise<MessageContent> {
  const kept = db
    .prepare("SELECT html, text FROM contents WHERE message_id = ?")
    .get(messageId) as unknown as MessageContent | undefined;
  if (kept) return kept;
  const message = db
    .prepare("SELECT connection_id, provider_id FROM messages WHERE id = ?")
    .get(messageId) as { connection_id: string; provider_id: string };
  const { adapter, context } = engine.open(message.connection_id);
  if (!adapter.content) return { html: null, text: null };
  const content = await adapter.content(context, message.provider_id);
  db.prepare("INSERT OR REPLACE INTO contents VALUES (?, ?, ?)").run(
    messageId,
    content.html,
    content.text,
  );
  return content;
}
