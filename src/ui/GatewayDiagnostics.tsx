import { useEffect, useState } from "react";
import { getGatewayReadiness, getCatalogConnectionStatus, type GatewayReadiness, type CatalogConnectionStatus } from "../api/ytmusic";

/** Live, deliberately read-only backend diagnostics.
 * No developer sessions or personal Google credentials are sent.
 */
export function GatewayDiagnostics(){
  const [revision,setRevision]=useState(0);
  const [loading,setLoading]=useState(false);
  const [result,setResult]=useState<GatewayReadiness|null>(null);
  const [error,setError]=useState<string|null>(null);
  const [catalog,setCatalog]=useState<CatalogConnectionStatus|null>(null);
  const [catalogDone,setCatalogDone]=useState(false);
  useEffect(()=>{
    const controller=new AbortController();
    setLoading(true);setResult(null);setError(null);setCatalog(null);setCatalogDone(false);
    void getCatalogConnectionStatus(controller.signal)
      .then(value=>{if(!controller.signal.aborted)setCatalog(value)})
      .catch(()=>{/* connectivity and catalog status are independent */})
      .finally(()=>{if(!controller.signal.aborted)setCatalogDone(true)});
    void getGatewayReadiness(controller.signal)
      .then(value=>{if(!controller.signal.aborted)setResult(value)})
      .catch(problem=>{if(!controller.signal.aborted)setError(
        problem instanceof Error?problem.message:"Music is temporarily unavailable.")})
      .finally(()=>{if(!controller.signal.aborted)setLoading(false)});
    return ()=>controller.abort();
  },[revision]);
  return <section className="setting-group backend-diagnostics"
    aria-labelledby="backend-status-title">
    <div className="backend-diagnostics-heading">
      <div><h3 id="backend-status-title">Music connection</h3></div>
      <button type="button" className="action" disabled={loading}
        onClick={()=>setRevision(value=>value+1)}>
        {loading?"Checking…":"Check again"}
      </button>
    </div>
    <div className="backend-status" role="status" aria-live="polite">
      <span className={"backend-status-light"+(result?" is-ready":error?" is-error":"")}/>
      <div>
        <strong>{loading?"Checking connection…":result?"Connected":error?"Couldn’t connect":"Waiting"}</strong>
        {error&&<small>{error}</small>}
        {result&&<><small>{!catalogDone?"Checking music sources…":!catalog?"Music source status unavailable":catalog.addonConfigured?"External music source configured":"No external music source configured"}</small>
          {catalog&&<small>{catalog.audioEngine==="dual-only"?"Dual-engine audio mode":catalog.audioEngine==="compatible"?"Compatibility audio mode":"Audio mode unknown"}</small>}
          <small>Connection status does not confirm that every recording is playable.</small></>}
      </div>
    </div>
  </section>;
}
