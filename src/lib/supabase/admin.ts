import "server-only";

import { createClient as createSupabaseClient, type User } from "@supabase/supabase-js";
import { getPublicEnvironment } from "@/lib/env";
import type { Database } from "@/types/database.types";

export function createAdminClient() {
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!serviceRoleKey) return null;
  const environment = getPublicEnvironment();
  return createSupabaseClient<Database>(environment.NEXT_PUBLIC_SUPABASE_URL, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });
}

export async function getAuthUsersById(ids: string[]) {
  const requested = new Set(ids);
  const users = new Map<string, User>();
  const admin = createAdminClient();
  if (!admin || !requested.size) return users;

  for (let page = 1; page <= 10 && users.size < requested.size; page += 1) {
    const result = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (result.error) return new Map<string, User>();
    for (const user of result.data.users) if (requested.has(user.id)) users.set(user.id, user);
    if (result.data.users.length < 1000) break;
  }
  return users;
}
