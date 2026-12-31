"use client";

import { useState } from "react";
import type { FeatureKey } from "@/lib/features";
import { pagesOf, ROLE_LABEL, type Role } from "@/lib/roles";
import { call, Modal } from "../shared";

/** What `superadmin_page_limits` returns: the hidden pages of each role and person that has its own setting. */
export type PageLimits = { roles: Partial<Record<Role, string[]>>; people: Record<string, string[]> };

/** Pages that only exist while a feature is on; the sidebar hides them otherwise. */
const NEEDS: Record<string, FeatureKey> = {
  "/pickup": "reception", "/kitchen": "kitchen", "/reception": "reception", "/waiter": "digital_menu", "/settings/tables": "digital_menu",
};

export type Chosen = { role: Role; member?: { id: string; name: string } };

/** Tick the pages a role, or one person, may open. */
export function PagesDialog({ business, features, limits, chosen, onDone, onClose }: {
  business: string; features: FeatureKey[]; limits: PageLimits; chosen: Chosen; onDone: () => void; onClose: () => void;
}) {
  const { role, member } = chosen;
  const roleHidden = limits.roles[role] ?? [];
  const personHidden = member ? limits.people[member.id] : undefined;
  const [own, setOwn] = useState(!!personHidden);
  const [hidden, setHidden] = useState<string[]>(personHidden ?? roleHidden);
  const pages = pagesOf(role).filter(([path]) => !NEEDS[path] || features.includes(NEEDS[path]));
  const following = !!member && !own;
  const shownHidden = following ? roleHidden : hidden;

  return (
    <Modal title={member ? `Pages of ${member.name}` : `Pages of every ${ROLE_LABEL[role].toLowerCase()}`} onClose={onClose}
      onSave={async () => {
        await call("superadmin_set_pages", {
          target: business, for_role: member ? null : role, member: member?.id ?? null, hidden_list: following ? null : hidden,
        });
        onDone();
      }}>
      {member && (
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={following} onChange={(e) => { setOwn(!e.target.checked); setHidden(roleHidden); }} />
          Same as every {ROLE_LABEL[role].toLowerCase()}
        </label>
      )}
      <fieldset className="space-y-1" disabled={following}>
        <legend className="font-medium">Can open</legend>
        {pages.map(([path, label]) => (
          <label key={path} className={`flex items-center gap-2 ${following ? "text-muted" : ""}`}>
            <input type="checkbox" checked={!shownHidden.includes(path)}
              onChange={(e) => setHidden(e.target.checked ? hidden.filter((p) => p !== path) : [...hidden, path])} />
            {label}
          </label>
        ))}
      </fieldset>
      <p className="text-xs text-muted">
        Only the pages this role can have are listed. For more, change the role. Profile and sign out always stay.
      </p>
    </Modal>
  );
}
