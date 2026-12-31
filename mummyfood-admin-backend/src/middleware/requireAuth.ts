import { NextFunction, Request, Response } from 'express';
import { verifyAccessToken } from '../services/authService';

export interface AuthenticatedRequest extends Request {
  admin?: {
    id: string;
    username: string;
    displayName: string;
  };
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  const token = header.slice('Bearer '.length).trim();
  const payload = verifyAccessToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Invalid or expired access token.' });
    return;
  }

  req.admin = {
    id: payload.sub,
    username: payload.username,
    displayName: payload.displayName,
  };
  next();
}
