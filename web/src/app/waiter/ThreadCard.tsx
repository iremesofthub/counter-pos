"use client";

import { useState } from "react";
import type { Thread } from "./threads";

const QUICK = ["On my way", "Yes, right away", "About 5 minutes"];

/** One table's conversation, with ready-made answers for a busy waiter. */
export function ThreadCard({ thread, busy, onReply }: { thread: Thread; busy: boolean; onReply: (body: string) => void }) {
  const [text, setText] = useState("");
  return (
    <article className={`card space-y-2 p-3 ${thread.waiting ? "border-2! border-accent!" : ""}`}>
      <h3 className="text-xl font-bold">Table {thread.table}</h3>
      <ul className="max-h-48 space-y-1 overflow-y-auto">
        {thread.messages.map((m) => (
          <li key={m.id} className={`w-fit max-w-[85%] rounded-lg px-3 py-1.5 break-words ${m.from_staff ? "ml-auto bg-accent/10" : "bg-tint"}`}>
            {m.from_staff && <span className="block text-xs text-muted">{m.sender}</span>}
            {m.body}
          </li>
        ))}
      </ul>
      {thread.waiting && (
        <div className="flex flex-wrap gap-2">
          {QUICK.map((q) => <button key={q} type="button" className="btn" disabled={busy} onClick={() => onReply(q)}>{q}</button>)}
        </div>
      )}
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); onReply(text.trim()); setText(""); }}>
        <input className="field text-base" maxLength={200} placeholder="Write to the table" aria-label={`Message to table ${thread.table}`} value={text} onChange={(e) => setText(e.target.value)} />
        <button className="btn btn-primary" disabled={busy || !text.trim()}>Send</button>
      </form>
    </article>
  );
}
