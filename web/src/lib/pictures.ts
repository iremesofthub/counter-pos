import type { SupabaseClient } from "@supabase/supabase-js";

/** Where hosted pictures live. public/sw.js keeps its own copy of this address. */
export const PICTURE_HOST = "https://res.cloudinary.com/";

/**
 * Sends one picked picture to the picture host and returns its link. Any failure (no connection,
 * no host set up, not allowed) keeps the picture itself, so saving an item never depends on it.
 */
export async function uploadPicture(client: SupabaseClient, business: string, image: string): Promise<string> {
  if (!image.startsWith("data:")) return image;
  try {
    const { data } = await client.auth.getSession();
    const token = data.session?.access_token;
    if (!token) return image;
    const res = await fetch("/api/pictures", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ business, image }),
      signal: AbortSignal.timeout(20_000),
    });
    const url = res.ok ? String((await res.json()).url ?? "") : "";
    return url.startsWith(PICTURE_HOST) ? url : image;
  } catch {
    return image;
  }
}

/** Swaps the pictures held inside rows for links, and notes each link on this device with `save`. */
export async function hostPictures<T extends { id: string; image?: string }>(
  client: SupabaseClient,
  business: string,
  rows: T[],
  save: (id: string, was: string, link: string) => Promise<unknown>,
): Promise<T[]> {
  const out: T[] = [];
  for (const row of rows) {
    const link = row.image ? await uploadPicture(client, business, row.image) : row.image;
    if (row.image && link && link !== row.image) {
      await save(row.id, row.image, link);
      out.push({ ...row, image: link });
    } else {
      out.push(row);
    }
  }
  return out;
}

/** Asks the offline worker to keep a copy of every hosted picture, including ones never yet on screen. */
export function keepPictures(images: (string | undefined)[]) {
  if (typeof navigator === "undefined") return;
  const cache = [...new Set(images.filter((i): i is string => !!i && i.startsWith(PICTURE_HOST)))];
  if (cache.length) navigator.serviceWorker?.controller?.postMessage({ cache });
}
