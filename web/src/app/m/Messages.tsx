"use client";

import { useState } from "react";
import type { GuestMessage } from "./api";

/** The customer's side of a conversation with the staff. */
export function Messages({ messages, busy, notice, onSend }: {
  messages: GuestMessage[]; busy: boolean; notice: string;
  /** True once the message is in, so a refused one stays in the box. */
  onSend: (body: string) => Promise<boolean>;
}) {
  const [text, setText] = useState("");
  return (
    <div className="space-y-3">
      {messages.length === 0 && <p className="text-muted">Write to the staff, for example “Less ice, please”.</p>}
      <ul className="space-y-2">
        {messages.map((m) => (
          <li key={m.id} className={`w-fit max-w-[85%] rounded-lg px-3 py-2 break-words ${m.fromStaff ? "bg-tint" : "ml-auto bg-accent/10"}`}>
            {m.fromStaff && <span className="block text-xs text-muted">{m.sender || "Waiter"}</span>}
            {m.body}
          </li>
        ))}
      </ul>
      {notice && <p role="alert" className="text-bad">{notice}</p>}
      <form className="flex gap-2" onSubmit={async (e) => { e.preventDefault(); if (await onSend(text.trim())) setText(""); }}>
        <input className="field text-base" maxLength={200} placeholder="Your message" aria-label="Your message" value={text} onChange={(e) => setText(e.target.value)} />
        <button className="btn btn-primary min-h-11" disabled={busy || !text.trim()}>Send</button>
      </form>
    </div>
  );
}
