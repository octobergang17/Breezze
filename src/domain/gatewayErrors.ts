/** Product-safe backend errors. Never render arbitrary provider exception
 * text or signed URLs from a third-party response to the end user.
 */
export function gatewayErrorMessage(status:number, error:unknown):string {
  if(status===503){
    return error==="Music provider is temporarily unavailable."
      ? "Music provider is temporarily unavailable. Try again later."
      : "Breezze music gateway is busy. Retry in a moment.";
  }
  if(status===429)return "Music discovery is rate-limited. Retry shortly.";
  if(status===504)return "Music provider timed out. Retry this request.";
  if(status===502)return "YouTube Music could not complete that request.";
  if(status===401||status===403)
    return "Music backend denied access. Check the app's connection settings.";
  return "Breezze music request failed ("+status+").";
}
