import type { Message } from "./chat-store";

const TEMP_PREFIX = "temp-";
let counter = 0;

/** Shown straight away, until the saved message arrives. */
export const draftMessage = (
  conversationId: string,
  senderId: string,
  content: string
): Message => ({
  id: `${TEMP_PREFIX}${++counter}`,
  conversation_id: conversationId,
  sender_id: senderId,
  content,
  created_at: new Date().toISOString(),
  is_read: false,
});

/**
 * Adds a message from the server. It takes the place of its own draft if there is
 * one; a second message with the same text is a new message, not a duplicate.
 */
export function mergeMessage(messages: Message[], saved: Message): Message[] {
  if (messages.some((m) => m.id === saved.id)) return messages;

  const draft = messages.findIndex(
    (m) =>
      m.id.startsWith(TEMP_PREFIX) &&
      m.sender_id === saved.sender_id &&
      m.content === saved.content
  );
  if (draft === -1) return [...messages, saved];
  return messages.map((m, index) => (index === draft ? saved : m));
}
