import type { SupabaseClient } from "@supabase/supabase-js";
import { db } from "./db";
import { loadSettings, saveSettings, type Settings } from "./settings";

/** The part of the settings that belongs to the business, not to one device. */
const SHARED = ["name", "branch", "phone", "address", "logo"] as const;

/**
 * Which way the profile has to travel. A change waiting here wins; an owner's device also
 * sends what it already holds when the server has never had a profile.
 */
export function profileStep(at: { server: string | null; device: string; dirty: boolean; owner: boolean; local: Settings }): "send" | "fetch" | null {
  const { server, device, dirty, owner, local } = at;
  if (owner && (dirty || (!server && !!(local.logo || local.phone || local.address)))) return "send";
  return server && server !== device ? "fetch" : null;
}

/** Saves the Settings form. A change to the shared part is uploaded at the next sync. */
export async function saveProfile(next: Settings): Promise<void> {
  await db.transaction("rw", db.meta, async () => {
    const before = await loadSettings();
    await saveSettings(next);
    if (SHARED.some((key) => before[key] !== next[key])) await db.meta.put({ key: "profileDirty", value: 1 });
  });
}

/** Part of every sync, after the role is known. */
export async function syncProfile(client: SupabaseClient, business: string): Promise<void> {
  const row = await client.from("businesses").select("profile_at").eq("id", business).single();
  if (row.error) throw new Error(row.error.message);
  const local = await loadSettings();
  const step = profileStep({
    server: row.data.profile_at,
    device: String((await db.meta.get("profileAt"))?.value ?? ""),
    dirty: !!(await db.meta.get("profileDirty")),
    owner: (await db.meta.get("role"))?.value === "owner",
    local,
  });

  if (step === "send") {
    const sent = await client.rpc("set_business_profile", {
      target: business, business_name: local.name, branch_name: local.branch,
      new_phone: local.phone, new_address: local.address, new_logo: local.logo,
    });
    if (sent.error) throw new Error(sent.error.message);
    await db.transaction("rw", db.meta, async () => {
      await db.meta.put({ key: "profileAt", value: sent.data });
      // Saved again while this was uploading: leave it waiting.
      const now = await loadSettings();
      if (SHARED.every((key) => now[key] === local[key])) await db.meta.delete("profileDirty");
    });
  } else if (step === "fetch") {
    const [profile, branch] = await Promise.all([
      client.from("businesses").select("name, phone, address, logo, profile_at").eq("id", business).single(),
      client.from("branches").select("name").eq("business_id", business).order("id").limit(1).maybeSingle(),
    ]);
    const error = profile.error ?? branch.error;
    if (error) throw new Error(error.message);
    const { name, phone, address, logo, profile_at } = profile.data!;
    await db.transaction("rw", db.meta, async () => {
      const current = await loadSettings();
      await saveSettings({ ...current, name, phone, address, logo, branch: branch.data?.name ?? current.branch });
      await db.meta.put({ key: "profileAt", value: profile_at });
      // Only reachable for someone who may not change it, so nothing of theirs is waiting.
      await db.meta.delete("profileDirty");
    });
  }
}
