import { createPlaidLinkSession } from 'react-native-plaid-link-sdk';

// Opens Plaid's bank sign-in screen. Resolves with the public token, or null if the person backed out.
export function openPlaidLink(linkToken: string): Promise<{ publicToken: string; institution?: string } | null> {
  return new Promise(async (resolve, reject) => {
    try {
      const session = await createPlaidLinkSession({
        token: linkToken,
        onSuccess: (s) => resolve({ publicToken: s.publicToken, institution: s.metadata.institution?.name }),
        onExit: () => resolve(null),
        onEvent: () => {},
      });
      await session.open();
    } catch (e) {
      reject(e);
    }
  });
}
