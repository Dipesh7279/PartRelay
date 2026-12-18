import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { rateLimit } from 'express-rate-limit';
import { config, isDemo, isJudge } from './config.js';
import { first } from './database.js';
import { ensure } from './errors.js';
import { loginSchema, parse } from './validation.js';

const cookie = 'partrelay_session';
const sessionOptions = { httpOnly: true, sameSite: 'strict', secure: config.NODE_ENV === 'production', path: '/' };
const jwtOptions = { issuer: 'partrelay', audience: 'partrelay-web' };
const fallbackHash = bcrypt.hashSync('partrelay-invalid-account-placeholder', 10);
export const loginLimit = rateLimit({
  windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: 'draft-8', legacyHeaders: false,
  skipSuccessfulRequests: true, message: { error: 'Too many sign-in attempts. Try again shortly.' }
});

const userSql = `SELECT u.id, u.name, u.email, u.role, u.organization_id, org.name AS organization, org.cluster
  FROM users u JOIN organizations org ON org.id = u.organization_id`;

export function createAuth(db) {
  async function login(req, res) {
    const { email, password } = parse(loginSchema, req.body);
    const identity = await first(db, 'SELECT id, password_hash FROM users WHERE email = ? AND active', [email]);
    const matches = await bcrypt.compare(password, identity?.password_hash ?? fallbackHash);
    ensure(identity && matches, 401, 'Email or password is incorrect.');
    const user = await first(db, `${userSql} WHERE u.id = ? AND u.active`, [identity.id]);
    ensure(user, 401, 'Email or password is incorrect.');
    const token = jwt.sign({}, config.JWT_SECRET, { ...jwtOptions, algorithm: 'HS256', subject: String(identity.id), expiresIn: '8h' });
    res.cookie(cookie, token, { ...sessionOptions, maxAge: 8 * 60 * 60 * 1000 }).json({ user, demo: isDemo, judge: isJudge });
  }

  async function authenticate(req, _res, next) {
    const token = req.cookies[cookie];
    ensure(token, 401, 'Sign in to continue.');
    let identity;
    try {
      identity = jwt.verify(token, config.JWT_SECRET, { ...jwtOptions, algorithms: ['HS256'] }).sub;
    } catch {
      ensure(false, 401, 'Your session expired. Sign in again.');
    }
    const user = await first(db, `${userSql} WHERE u.id = ? AND u.active`, [identity]);
    ensure(user, 401, 'Your account is no longer available.');
    req.user = user;
    next();
  }

  const logout = (_req, res) => res.clearCookie(cookie, sessionOptions).status(204).end();
  return { login, authenticate, logout };
}

export const requireRole = role => (req, _res, next) => {
  ensure(req.user.role === role, 403, 'Your account does not have permission for this action.');
  next();
};
