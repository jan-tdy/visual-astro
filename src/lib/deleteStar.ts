import type { SupabaseClient } from "@supabase/supabase-js";

export type DeleteStarResult = "deleted" | "has_observations" | { error: string };

/**
 * Deletes a catalog star only if it has no observations.
 *
 * observations.star_id is ON DELETE CASCADE, so a plain DELETE would silently wipe
 * every observation ever recorded for the star in all sessions. The
 * delete_unobserved_stars RPC does the check atomically and returns the ids it
 * actually deleted: an empty list (not an error) means the star was kept.
 */
export async function deleteStarIfUnobserved(
  client: Pick<SupabaseClient, "rpc">,
  id: string,
): Promise<DeleteStarResult> {
  const { data, error } = await client.rpc("delete_unobserved_stars", { p_star_ids: [id] });
  if (error) return { error: error.message };
  return Array.isArray(data) && data.includes(id) ? "deleted" : "has_observations";
}
