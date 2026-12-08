import { useEffect, useRef, useState } from "react";
import { finishEmailSignIn } from "./emailSignIn";
import type { User } from "@supabase/supabase-js";
import type { LocalLibrary } from "../domain/localLibrary";
import {
  deleteCloudLibrary, downloadCloudLibrary, getCloudClient, uploadCloudLibrary,
} from "./cloudLibrary";

export function CloudAccountPanel({library,onRestore,emailReturnError}:{
  library:LocalLibrary;onRestore:(next:LocalLibrary)=>void;emailReturnError:boolean;
}) {
  const client=getCloudClient();
  const [user,setUser]=useState<User|null>(null);
  const [email,setEmail]=useState("");
  const [code,setCode]=useState("");
  const [busy,setBusy]=useState(false);
  const [status,setStatus]=useState("");
  const [error,setError]=useState(emailReturnError ? "This email link could not sign you in. Request a fresh sign-in email below." : "");
  const busyRef=useRef(false);
  const accountId=useRef<string | null>(null);
  const restoreVersion=useRef(0);
  useEffect(()=>()=>{restoreVersion.current++;},[library]);
  useEffect(()=>{
    if(!client)return;
    let alive=true;
    let sessionChanged=false;
    void client.auth.getUser().then(({data})=>{
      if(alive && !sessionChanged){accountId.current=data.user?.id??null;setUser(data.user??null);}
    }).catch(()=>{if(alive && !sessionChanged)setUser(null)});
    const {data}=client.auth.onAuthStateChange((_event,session)=>{
      if(!alive)return;
      sessionChanged=true;
      const id=session?.user?.id??null;
      if(id!==accountId.current){
        restoreVersion.current++;
        setStatus("");setError("");
      }
      accountId.current=id;
      if(alive)setUser(session?.user??null);
    });
    return ()=>{alive=false;data.subscription.unsubscribe()};
  },[client]);

  async function perform(task:()=>Promise<void>){
    if(busyRef.current)return;
    busyRef.current=true;
    setBusy(true);setStatus("");setError("");
    try{await task()}catch(problem){
      setError(problem instanceof Error?problem.message:"Cloud service unavailable.");
    }finally{busyRef.current=false;setBusy(false)}
  }
  async function sendCode(){
    if(!client)return;
    const address=email.trim().toLowerCase();
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)){
      setError("Enter a valid email address.");return;
    }
    await perform(async()=>{
      const {error}=await client.auth.signInWithOtp({email:address,
        options:location.protocol==="https:" ? {emailRedirectTo:location.origin+"/"} : undefined,
      });
      if(error)throw error;
      setStatus("Check your inbox. Open the link, or copy it into Breezze on this device.");
    });
  }
  async function verifyCode(){
    if(!client)return;
    const address=email.trim().toLowerCase();
    const proof=code;
    setCode("");
    await perform(async()=>{
      const verified=await finishEmailSignIn(client,address,proof);
      setUser(verified);
      setStatus("Signed in. Cloud library upload and restore are available.");
    });
  }
  async function upload(){
    if(!client || !user || !window.confirm(
      "Upload this device's library metadata to your Breezze cloud account? It will replace your previous cloud snapshot. No audio/video files will be uploaded."))return;
    await perform(async()=>{
      const expected=user.id;
      await uploadCloudLibrary(client,library,expected);
      if(accountId.current!==expected)return;
      setStatus("Cloud library metadata uploaded. This device's library was preserved.");
    });
  }
  async function restore(){
    if(!client||!user)return;
    await perform(async()=>{
      const version=restoreVersion.current;
      const snapshot=await downloadCloudLibrary(client,user.id);
      if(restoreVersion.current!==version||accountId.current!==user.id)return;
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
    if(!client || !user || !window.confirm(
      "Permanently delete this cloud library backup? Your library on this device will stay unchanged."))return;
    await perform(async()=>{
      const expected=user.id;
      await deleteCloudLibrary(client,expected);
      if(accountId.current!==expected)return;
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
    <p>Back up or restore your playlists, likes and history. Music files stay on this device.</p>
    {!client ? <div className="cloud-not-configured" role="status">
      <strong>Cloud sign-in is unavailable in this build.</strong>
      <span>Your on-device profile is ready to use.</span>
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
        <label htmlFor="cloud-code">Verification link or code from your email</label>
        <div>
          <input id="cloud-code" type="password" spellCheck={false}
            autoComplete="one-time-code" maxLength={4096}
            placeholder="Paste link or code" value={code}
            onChange={event=>setCode(event.target.value)}/>
          <button type="submit" className="action"
            disabled={busy||!email.trim()||!code.trim()}>Verify and sign in</button>
        </div>
      </form>
    </>}
    {busy&&<p role="status" className="cloud-message">Contacting cloud account…</p>}
    {status&&<p role="status" className="cloud-message">{status}</p>}
    {error&&<p role="alert" className="cloud-message cloud-message-error">{error}</p>}
  </section>;
}
