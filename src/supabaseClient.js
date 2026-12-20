
import { createClient } from "@supabase/supabase-js";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;

const supabaseKey =
  import.meta.env.VITE_SUPABASE_LEGACY_ANON_KEY ||
  import.meta.env.VITE_SUPABASE_ANON_KEY;

console.log("Supabase URL:", supabaseUrl);
console.log("Key prefix:", supabaseKey?.slice(0, 15));

export const supabase = createClient(
  supabaseUrl,
  supabaseKey
);
