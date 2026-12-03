import { createClient, type SupabaseClient, type VerifyOtpParams } from "@supabase/supabase-js";
import { validateCloudConfig } from "./cloudLibrary";

function verification(input:string, email:string, origin:string): VerifyOtpParams {
  const value=input.trim();
  if (/^\d{6,8}$/.test(value)) return {type:"email",email,token:value};
  let link:URL;
  try { link=new URL(value); } catch { throw new Error("Enter the code or copy the verification link from your Breezze email."); }
  const type=link.searchParams.get("type");
  const hash=link.searchParams.get("token");
  if(link.origin!==origin || link.username || link.password || link.pathname!=="/auth/v1/verify" ||
     !["signup","magiclink","email"].includes(type??"") || !hash || !/^[\w-]{20,200}$/.test(hash))
    throw new Error("Copy the original verification link from your Breezze email.");
  return {type:type as "signup"|"magiclink"|"email",token_hash:hash};
}

/** Validate the email identity before installing a session in the active app. */
export async function finishEmailSignIn(client:SupabaseClient, email:string, input:string) {
  const config=validateCloudConfig(import.meta.env.VITE_BREEZZE_SUPABASE_URL,
    import.meta.env.VITE_BREEZZE_SUPABASE_PUBLISHABLE_KEY);
  if(!config) throw new Error("Cloud sign-in is unavailable.");
  const params=verification(input,email,config.url);
  const verifier=createClient(config.url,config.publishableKey,{auth:{
    persistSession:false,autoRefreshToken:false,detectSessionInUrl:false,
    storageKey:"breezze-email-verification-"+crypto.randomUUID(),
  }});
  const {data,error}=await verifier.auth.verifyOtp(params);
  if(error || !data.session)throw new Error("This verification has expired or was already used. Request a new email.");
  if(data.user?.email?.toLowerCase()!==email)
    throw new Error("The email address does not match this verification. Request a new email for the address shown.");
  const result=await client.auth.setSession({access_token:data.session.access_token,refresh_token:data.session.refresh_token});
  if(result.error || !result.data.user)throw new Error("Couldn’t open the verified session on this device. Request a new email.");
  return result.data.user;
}
