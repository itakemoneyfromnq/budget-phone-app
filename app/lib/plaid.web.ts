// Plaid's phone library has no web version; the web preview uses the test bank only.
export async function openPlaidLink(_linkToken: string): Promise<{ publicToken: string; institution?: string } | null> {
  throw new Error('Connect a real bank from the phone app.');
}
