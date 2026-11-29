import { useEffect, useState } from "react";
import { getGatewayReadiness, type GatewayReadiness } from "../api/ytmusic";

/** Live, deliberately read-only backend diagnostics.
 * No developer sessions or personal Google credentials are sent.
 */
export function GatewayDiagnostics(){
  const [revision,setRevision]=useState(0);
  const [loading,setLoading]=useState(false);
  const [result,setResult]=useState<GatewayReadiness|null>(null);
  const [error,setError]=useState<string|null>(null);
  useEffect(()=>{
    const controller=new AbortController();
    setLoading(true);setResult(null);setError(null);
    void getGatewayReadiness(controller.signal)
      .then(value=>{if(!controller.signal.aborted)setResult(value)})
      .catch(problem=>{if(!controller.signal.aborted)setError(
        problem instanceof Error?problem.message:"Backend could not be reached.")})
      .finally(()=>{if(!controller.signal.aborted)setLoading(false)});
    return ()=>controller.abort();
  },[revision]);
  return <section className="setting-group backend-diagnostics"
    aria-labelledby="backend-status-title">
    <div className="backend-diagnostics-heading">
      <div><h3 id="backend-status-title">Music backend diagnostics</h3>
        <p>Connection and capacity check for the Breezze discovery gateway.
          This does not test audio playback, video embedding or downloads.</p></div>
      <button type="button" className="action" disabled={loading}
        onClick={()=>setRevision(value=>value+1)}>
        {loading?"Checking…":"Check again"}
      </button>
    </div>
    <div className="backend-status" role="status" aria-live="polite">
      <span className={"backend-status-light"+(result?" is-ready":error?" is-error":"")}/>
      <div>
        <strong>{loading?"Checking Breezze music gateway":
          result?"Gateway accepts requests":
          error?"Gateway unavailable":"Not checked"}</strong>
        {result?<small>Public-only ytmusicapi discovery · No media stored ·
          Upstream provider and playable audio are not verified by this check.</small>:
          error?<small>{error}</small>:
          <small>Backend connectivity is being checked.</small>}
      </div>
    </div>
    {error&&<p className="backend-help">When the app is running on a phone or
      desktop, it needs its own reachable HTTPS music gateway. The development
      gateway at 127.0.0.1 is available only to the computer running it.</p>}
  </section>;
}
