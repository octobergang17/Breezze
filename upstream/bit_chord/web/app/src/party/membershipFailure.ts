/** Only a terminal response for the still-current membership may mutate party state. */
export async function applyCurrentMembershipFailure<T>(
  request: () => Promise<Response>,
  isCurrent: () => boolean,
  decode: (response: Response) => Promise<T>,
  onFailure: (error: T) => void,
): Promise<void> {
  const response = await request();
  if (!isCurrent() || (response.status !== 401 && response.status !== 404)) return;
  const error = await decode(response);
  if (isCurrent()) onFailure(error);
}


/** A reconnect probe must not forward ambient credentials or wait indefinitely. */
export function requestMembershipStatus(url: string, token: string): Promise<Response> {
  return fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(10_000),
    credentials: 'omit',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
  });
}
