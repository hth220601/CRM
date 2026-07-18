import { cache } from "react";
import { createServerSupabaseClient } from "@/src/lib/supabase/server";

export const getCurrentUser = cache(async () => {
  const supabase = await createServerSupabaseClient();
  if (!supabase) return null;

  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error) return null;
  return user;
});

