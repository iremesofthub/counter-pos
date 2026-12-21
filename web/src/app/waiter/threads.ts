export type Message = {
  id: string; chat: string; table: string; from_staff: boolean; sender: string; body: string; created_at: string;
};
export type Thread = { chat: string; table: string; messages: Message[]; waiting: boolean };

/** One conversation per customer phone; those waiting for an answer come first, oldest first. */
export function threads(messages: Message[]): Thread[] {
  const chats = new Map<string, Message[]>();
  for (const m of [...messages].sort((a, b) => a.created_at.localeCompare(b.created_at))) {
    chats.set(m.chat, [...(chats.get(m.chat) ?? []), m]);
  }
  return [...chats.values()]
    .map((list) => ({ chat: list[0].chat, table: list[0].table, messages: list, waiting: !list.at(-1)!.from_staff }))
    .sort((a, b) => Number(b.waiting) - Number(a.waiting) || a.messages.at(-1)!.created_at.localeCompare(b.messages.at(-1)!.created_at));
}
