/** Product-safe backend errors. Never render arbitrary provider exception
 * text or signed URLs from a third-party response to the end user.
 */
export function gatewayErrorMessage(status:number, error:unknown):string {
  if(status===503){
    return error==="Music provider is temporarily unavailable."
      ? "Music is temporarily unavailable. Try again later."
      : "Music is busy. Try again in a moment.";
  }
  if(status===429)return "Too many requests. Try again shortly.";
  if(status===504)return "Music timed out. Try again.";
  if(status===502)return "Music couldn’t load. Try again.";
  if(status===401||status===403)
    return "This music is unavailable with your current access.";
  return "Music couldn’t load. Try again.";
}

/** Typed, sanitized transport errors. Only an explicitly transient upstream
 * failure may trigger the independent, rights-checked same-recording route. */
export class GatewayRequestError extends Error {
  readonly retryIndependentAudio:boolean;
  constructor(message:string,retryIndependentAudio=false){
    super(message);
    this.name="GatewayRequestError";
    this.retryIndependentAudio=retryIndependentAudio;
  }
}
export function gatewayResponseError(status:number,error:unknown):GatewayRequestError{
  const independent=status===502||status===504||
    (status===503&&(error==="Music provider circuit open. Retry shortly."||
      error==="Music provider is temporarily unavailable."));
  return new GatewayRequestError(gatewayErrorMessage(status,error),independent);
}
export function canRecoverIndependentAudio(error:unknown):boolean{
  return error instanceof GatewayRequestError&&error.retryIndependentAudio;
}
