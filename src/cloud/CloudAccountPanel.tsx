import { useEffect, useState } from "react";
import type { User } from "@supabase/supabase-js";
import type { LocalLibrary } from "../domain/localLibrary";
import {
  deleteCloudLibrary, downloadCloudLibrary, getCloudClient, uploadCloudLibrary,
} from "./cloudLibrary";

export function CloudAccountPanel({library,onRestore}:{
  library:LocalLibrary;onRestore:(next:LocalLibrary)=>void;
}) {
  const client=getCloudClient();
  const [user,setUser]=useState<User|null>(null);
  const [email,setEmail]=useState("");
  const [code,setCode]=useState("");
  const [busy,setBusy]=useState(false);
  const [status,setStatus]=useState("");
  const [error,setError]=useState("");
  useEffect(()=>{
    if(!client)return;
    let alive=true;
    void client.auth.getUser().then(({data})=>{
      if(alive)setUser(data.user??null);
    }).catch(()=>{if(alive)setUser(null)});
    const {data}=client.auth.onAuthStateChange((_event,session)=>{
      if(alive)setUser(session?.user??null);
    });
    return ()=>{alive=false;data.subscription.unsubscribe()};
  },[client]);

  async function perform(task:()=>Promise<void>){
    if(busy)return;
    setBusy(true);setStatus("");setError("");
    try{await task()}catch(problem){
      setError(problem instanceof Error?problem.message:"Cloud service unavailable.");
    }finally{setBusy(false)}
  }
  async function sendCode(){
    if(!client)return;
    const address=email.trim().toLowerCase();
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)){
      setError("Enter a valid email address.");return;
    }
    await perform(async()=>{
      const {error}=await client.auth.signInWithOtp({email:address});
      if(error)throw error;
      setStatus("Sign-in email requested. Check your inbox; enter the code if your email template provides one, or use the secure sign-in link.");
    });
  }
  async function verifyCode(){
    if(!client)return;
    if(!/^\d{6,8}$/.test(code.trim())){
      setError("Enter the numeric email verification code.");return;
    }
    await perform(async()=>{
      const {data,error}=await client.auth.verifyOtp({
        email:email.trim().toLowerCase(), token:code.trim(),type:"email",
      });
      if(error)throw error;
      setUser(data.user??null);setCode("");
      setStatus("Signed in. Cloud library upload and restore are available.");
    });
  }
  async function upload(){
    if(!client || !window.confirm(
      "Upload this device's library metadata to your Breezze cloud account? It will replace your previous cloud snapshot. No audio/video files will be uploaded."))return;
    await perform(async()=>{
      await uploadCloudLibrary(client,library);
      setStatus("Cloud library metadata uploaded. This device's library was preserved.");
    });
  }
  async function restore(){
    if(!client)return;
    await perform(async()=>{
      const snapshot=await downloadCloudLibrary(client);
      if(!snapshot){setStatus("No cloud library snapshot exists for this account.");return}
      if(!window.confirm(
        "Replace all local Breezze profiles, playlists, likes and history on this device with your cloud snapshot? This cannot be undone unless you have a backup.")){
        setStatus("Restore cancelled. Local library has not changed.");
        return;
      }
      onRestore(snapshot);
      setStatus("Cloud library restored to this device.");
    });
  }
  async function deleteRemoteSnapshot(){
    if(!client || !window.confirm(
      "Permanently delete this cloud library backup? Your library on this device will stay unchanged."))return;
    await perform(async()=>{
      await deleteCloudLibrary(client);
      setStatus("Cloud backup deleted. Your on-device library was not changed.");
    });
  }
  async function signOut(){
    if(!client)return;
    await perform(async()=>{
      const {error}=await client.auth.signOut({scope:"local"});
      if(error)throw error;
      setUser(null);
      setStatus("Signed out on this device. Local music library remains available.");
    });
  }

  return <section className="setting-group cloud-accounts"
    aria-labelledby="breezze-cloud-title">
    <h3 id="breezze-cloud-title">Breezze cloud account & library sync</h3>
    <p>Local-first, optional cloud backup of profiles, playlists, likes and history.
      Music files, provider passwords, YouTube cookies and streaming URLs are never synced.
      Upload and Restore are manual, never automatic.</p>
    {!client ? <div className="cloud-not-configured" role="status">
      <strong>Cloud service is not configured.</strong>
      <span>Continue with on-device profiles. Cloud accounts need an active Supabase project,
        the Breezze owner-only database policy and public client configuration.</span>
    </div> : user ? <>
      <div className="cloud-account-status">
        <strong>Signed in to Breezze cloud</strong>
        <span>{user.email||"Verified cloud user"}</span>
      </div>
      <div className="cloud-account-actions">
        <button type="button" className="primary-action" disabled={busy}
          onClick={()=>void upload()}>Upload this device's library</button>
        <button type="button" className="action" disabled={busy}
          onClick={()=>void restore()}>Restore cloud library</button>
        <button type="button" className="action" disabled={busy}
          onClick={()=>void signOut()}>Sign out on this device</button>
        <button type="button" className="danger-action" disabled={busy}
          onClick={()=>void deleteRemoteSnapshot()}>Delete cloud backup</button>
      </div>
    </> : <>
      <p>Your Breezze cloud sign-in is separate from YouTube Music. Never enter
        your Google/YouTube password into Breezze.</p>
      <form className="cloud-account-form" onSubmit={event=>{
        event.preventDefault();void sendCode();
      }}>
        <label htmlFor="cloud-email">Email address</label>
        <div>
          <input id="cloud-email" type="email" autoComplete="email"
            required placeholder="you@example.com" value={email}
            onChange={event=>setEmail(event.target.value)}/>
          <button type="submit" className="action" disabled={busy}>Send sign-in email</button>
        </div>
      </form>
      <form className="cloud-account-form" onSubmit={event=>{
        event.preventDefault();void verifyCode();
      }}>
        <label htmlFor="cloud-code">Email code (if provided by your email template)</label>
        <div>
          <input id="cloud-code" type="text" inputMode="numeric"
            autoComplete="one-time-code" maxLength={8}
            placeholder="Verification code" value={code}
            onChange={event=>setCode(event.target.value)}/>
          <button type="submit" className="action"
            disabled={busy||!email.trim()}>Verify email code</button>
        </div>
      </form>
    </>}
    {busy&&<p role="status" className="cloud-message">Contacting cloud account…</p>}
    {status&&<p role="status" className="cloud-message">{status}</p>}
    {error&&<p role="alert" className="cloud-message cloud-message-error">{error}</p>}
  </section>;
}
