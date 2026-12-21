import { describe, expect, it } from "vitest";
import { threads, type Message } from "./threads";

const say = (chat: string, minute: number, from_staff: boolean): Message =>
  ({ id: `${chat}${minute}`, chat, table: chat, from_staff, sender: "", body: "hi", created_at: `2026-12-20T10:0${minute}:00Z` });

describe("table messages", () => {
  it("puts unanswered conversations first", () => {
    const list = threads([say("a", 1, false), say("a", 2, true), say("b", 4, false), say("c", 3, false)]);
    expect(list.map((t) => [t.chat, t.waiting])).toEqual([["c", true], ["b", true], ["a", false]]);
    expect(list[2].messages).toHaveLength(2);
  });
});
