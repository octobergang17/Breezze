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

/** Preserve a safe HTTP classification without exposing upstream response text. */
export class GatewayHttpError extends Error {
  readonly status:number;
  constructor(status:number, detail:unknown=null){
    super(gatewayErrorMessage(status,detail));
    this.name="GatewayHttpError";
    this.status=status;
  }
}
/** Explicit provider failure only. Never retry access denial, quotas, overload,
 * cancellation, or malformed identity responses as an alternate source. */
export function mayTryOpenAudio(error:unknown):boolean {
  return error instanceof GatewayHttpError&&(error.status===502||error.status===504);
}
