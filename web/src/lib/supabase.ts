import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_KEY;

/** Null when no backend is configured: the till still works on its own. */
export const supabase = url && key ? createClient(url, key) : null;
