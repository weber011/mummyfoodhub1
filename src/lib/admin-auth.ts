import { NextRequest } from 'next/server';
import { getSessionFromRequest } from './session';

const ADMIN_USER = process.env.ADMIN_USER || 'mummyfoodhubnoida';
const ADMIN_PASS = process.env.ADMIN_PASS || 'webbybuilderranchi';

/**
 * Validates admin authorization via EITHER:
 * 1. HTTP Basic Auth header matching admin credentials (used by /admin dashboard)
 * 2. Authenticated JWT session cookie with role === 'admin'
 */
export async function isAuthorizedAdmin(req: NextRequest): Promise<boolean> {
  const authHeader = req.headers.get('authorization');
  if (authHeader) {
    const [scheme, credentials] = authHeader.split(' ');
    if (scheme === 'Basic' && credentials) {
      try {
        const decoded = Buffer.from(credentials, 'base64').toString('utf-8');
        const colonIdx = decoded.indexOf(':');
        if (colonIdx !== -1) {
          const username = decoded.slice(0, colonIdx);
          const password = decoded.slice(colonIdx + 1);
          if (username === ADMIN_USER && password === ADMIN_PASS) {
            return true;
          }
        }
      } catch {
        // fall through to session check
      }
    }
  }

  const session = await getSessionFromRequest(req);
  return Boolean(session && session.role === 'admin');
}
