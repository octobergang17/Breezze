import { createClient, type SupabaseClient, type User } from "@supabase/supabase-js";
import { sanitizeLibrary, type LocalLibrary } from "../domain/localLibrary.ts";

export interface CloudConfig { url: string; publishableKey: string }
export const CLOUD_MAX_BYTES = 1_400_000;

/** Never connect a browser bundle with a secret / service-role key. */
export function validateCloudConfig(urlText: string | undefined,
  suppliedKey: string | undefined): CloudConfig | null {
  if (!urlText || !suppliedKey || suppliedKey.length < 16) return null;
  let url: URL;
  try { url = new URL(urlText); } catch { return null; }
  if (url.protocol !== "https:" || !url.hostname ||
      url.username || url.password || url.search || url.hash || url.pathname !== "/")
    return null;
  const key = suppliedKey.trim();
  if (key.startsWith("sb_secret_") || key.toLowerCase().includes("service_role"))
    return null;
  if (!key.startsWith("sb_publishable_")) {
    // Legacy anon JWTs are still supported; reject privileged JWT roles.
    const parts = key.split(".");
    if (parts.length !== 3) return null;
    try {
      const raw = parts[1].replace(/-/g, "+").replace(/_/g, "/");
      const payload = JSON.parse(atob(raw)) as {role?:unknown};
      if (payload.role !== "anon") return null;
    } catch { return null; }
  }
  return { url: url.origin, publishableKey:key };
}

export function cloudLibraryDocument(source: LocalLibrary): LocalLibrary {
  // All untrusted remote/local data must pass the existing V8 profile-bound
  // schema sanitizer. No media bytes or provider auth headers are included.
  const document = sanitizeLibrary(source);
  const bytes = new TextEncoder().encode(JSON.stringify(document)).byteLength;
  if (bytes > CLOUD_MAX_BYTES)
    throw new Error("Cloud library exceeds the 1.4 MB metadata limit. Reduce custom playlist covers before uploading.");
  return document;
}
export function readCloudLibraryDocument(value: unknown): LocalLibrary {
  if (!value || typeof value !== "object" ||
      Array.isArray(value) || (value as {version?:unknown}).version !== 2)
    throw new Error("Cloud library format is not recognized. Local data is unchanged.");
  const rawProfiles=(value as {profiles?:unknown}).profiles;
  const activeId=(value as {activeId?:unknown}).activeId;
  if (!Array.isArray(rawProfiles) || !rawProfiles.length ||
      rawProfiles.length > 5 ||
      typeof activeId !== "string" ||
      !rawProfiles.every(profile=>profile && typeof profile==="object" &&
        typeof profile.id==="string" && profile.id.trim().length>0 && profile.id.length<=150 &&
        typeof profile.name==="string") ||
      !rawProfiles.some(profile=>profile.id===activeId) ||
      new Set(rawProfiles.map(profile=>profile.id)).size!==rawProfiles.length)
    throw new Error("Cloud profile data is invalid. Local data is unchanged.");
  const raw = JSON.stringify(value);
  if (new TextEncoder().encode(raw).byteLength > CLOUD_MAX_BYTES)
    throw new Error("Cloud library exceeds the safe import limit.");
  const document=cloudLibraryDocument(value as LocalLibrary);
  // A restore is destructive after confirmation. Never accept a sanitized
  // snapshot that silently dropped profiles or switched the active identity.
  if(document.activeId!==activeId || document.profiles.length!==rawProfiles.length ||
      document.profiles.some((profile,index)=>profile.id!==rawProfiles[index].id))
    throw new Error("Cloud profile data is invalid. Local data is unchanged.");
  return document;
}

let shared: SupabaseClient | null = null;
export function getCloudClient(): SupabaseClient | null {
  const config = validateCloudConfig(
    import.meta.env?.VITE_BREEZZE_SUPABASE_URL,
    import.meta.env?.VITE_BREEZZE_SUPABASE_PUBLISHABLE_KEY,
  );
  if (!config) return null;
  shared ??= createClient(config.url,config.publishableKey,{
    auth: { persistSession:true,autoRefreshToken:true,detectSessionInUrl:true },
  });
  return shared;
}
export function requireCloudClient(): SupabaseClient {
  const client = getCloudClient();
  if (!client) throw new Error("Cloud accounts are not configured in this Breezze build.");
  return client;
}

export async function cloudUser(client: SupabaseClient, expectedUserId?:string): Promise<User> {
  // getUser makes a fresh request to Supabase Auth; unverified browser
  // metadata/local-profile IDs must never authorize cloud access.
  const {data,error}=await client.auth.getUser();
  if(error || !data.user) throw new Error("Sign in to your cloud account first.");
  if(expectedUserId!==undefined && data.user.id!==expectedUserId)
    throw new Error("Your cloud account changed. Review the active account and try again.");
  return data.user;
}

export async function uploadCloudLibrary(client: SupabaseClient, library: LocalLibrary, expectedUserId?:string):
  Promise<void> {
  const user=await cloudUser(client,expectedUserId);
  const document=cloudLibraryDocument(library);
  const {error}=await client.from("breezze_library_snapshots").upsert({
    user_id:user.id,
    document,
    updated_at:new Date().toISOString(),
  },{onConflict:"user_id"});
  if(error) throw new Error("Your backup couldn’t be saved. Try again.");
}

export async function downloadCloudLibrary(client: SupabaseClient, expectedUserId?:string):
  Promise<LocalLibrary | null> {
  const user=await cloudUser(client,expectedUserId);
  const {data,error}=await client.from("breezze_library_snapshots")
    .select("document")
    .eq("user_id",user.id)
    .maybeSingle();
  if(error) throw new Error("Your backup couldn’t be loaded. Try again.");
  if(!data) return null;
  return readCloudLibraryDocument(data.document);
}

/** Delete only the signed-in user's remote metadata snapshot. Local library
 * and login remain untouched; deletion is always initiated by the user.
 */
export async function deleteCloudLibrary(client: SupabaseClient, expectedUserId?:string): Promise<void> {
  const user=await cloudUser(client,expectedUserId);
  const {error}=await client.from("breezze_library_snapshots")
    .delete().eq("user_id",user.id);
  if(error) throw new Error("Your backup couldn’t be deleted. Try again.");
}
