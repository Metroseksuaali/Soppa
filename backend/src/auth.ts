import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { config } from './config';
import { query } from './db';
import { asyncHandler, HttpError } from './util';

export interface AuthUser {
  id: number;
  username: string;
  display_name: string;
  is_admin: boolean;
}

// Laajenna Express Request user-kentällä.
declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export const COOKIE_NAME = 'catering_token';

export function signToken(user: AuthUser): string {
  return jwt.sign(user, config.jwtSecret, { expiresIn: `${config.sessionDays}d` });
}

export function cookieOptions() {
  return {
    httpOnly: true,
    secure: config.cookieSecure,
    sameSite: 'lax' as const,
    maxAge: config.sessionDays * 24 * 60 * 60 * 1000,
    path: '/',
  };
}

// Vaatii kirjautuneen käyttäjän. Tili ja oikeudet luetaan kannasta joka pyynnöllä: eväste
// on voimassa 30 päivää, mutta käytöstä poistetun tilin pitää lakata toimimasta heti.
export const requireAuth = asyncHandler(async (req: Request, _res: Response, next: NextFunction) => {
  const token = req.cookies?.[COOKIE_NAME];
  if (!token) throw new HttpError(401, 'Kirjautuminen vaaditaan');
  let id: number;
  try {
    id = (jwt.verify(token, config.jwtSecret) as AuthUser).id;
  } catch {
    throw new HttpError(401, 'Istunto vanhentunut');
  }
  const { rows } = await query<AuthUser>(
    'SELECT id, username, display_name, is_admin FROM users WHERE id = $1 AND active',
    [id]
  );
  if (rows.length === 0) throw new HttpError(401, 'Tili ei ole käytössä');
  req.user = rows[0];
  next();
});

// Vaatii admin-oikeudet (requireAuth pitää ajaa ensin).
export function requireAdmin(req: Request, _res: Response, next: NextFunction) {
  if (!req.user?.is_admin) throw new HttpError(403, 'Vaatii ylläpitäjän oikeudet');
  next();
}
