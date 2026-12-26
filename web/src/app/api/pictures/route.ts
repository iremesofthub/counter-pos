import { createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

/** A shrunk 400px photo is far below this. */
const MAX_LENGTH = 1_500_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const say = (message: string, status: number) => Response.json({ message }, { status });

/** Stores one menu or stock picture for a business. Only its owner or a manager may. */
export async function POST(request: Request) {
  const { CLOUDINARY_CLOUD_NAME: cloud, CLOUDINARY_API_KEY: apiKey, CLOUDINARY_API_SECRET: secret } = process.env;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_KEY;
  if (!cloud || !apiKey || !secret || !url || !key) return say("Picture hosting is not set up.", 503);

  const token = request.headers.get("authorization")?.replace(/^Bearer /, "");
  if (!token) return say("Sign in first.", 401);

  const body = await request.json().catch(() => null);
  const business = String(body?.business ?? "");
  const image = String(body?.image ?? "");
  if (!UUID.test(business) || image.length > MAX_LENGTH || !/^data:image\/(webp|png|jpeg);base64,[A-Za-z0-9+/]+=*$/.test(image)) {
    return say("That is not a picture that can be stored.", 400);
  }

  const client = createClient(url, key, { global: { headers: { Authorization: `Bearer ${token}` } } });
  const { data: who } = await client.auth.getUser(token);
  if (!who.user) return say("Sign in first.", 401);
  const { data: member } = await client.from("memberships").select("role").eq("business_id", business).eq("user_id", who.user.id).maybeSingle();
  if (member?.role !== "owner" && member?.role !== "manager") return say("Only an owner or manager can change pictures.", 403);

  // Named after its content, so the same picture is stored once and a link never changes what it shows.
  const id = `counter-pos/${business}/${createHash("sha1").update(image).digest("hex").slice(0, 20)}`;
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signature = createHash("sha1").update(`overwrite=false&public_id=${id}&timestamp=${timestamp}${secret}`).digest("hex");
  const form = new FormData();
  for (const [name, value] of Object.entries({ overwrite: "false", public_id: id, timestamp, api_key: apiKey, signature, file: image })) {
    form.append(name, value);
  }

  const res = await fetch(`https://api.cloudinary.com/v1_1/${cloud}/image/upload`, { method: "POST", body: form }).catch(() => null);
  const stored = res?.ok ? await res.json() : null;
  if (!stored?.secure_url) {
    console.error("Picture upload failed:", res?.status);
    return say("The picture could not be stored.", 502);
  }
  return Response.json({ url: stored.secure_url });
}
