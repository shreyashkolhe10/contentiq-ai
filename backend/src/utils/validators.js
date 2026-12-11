import { AppError } from './AppError.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Returns cleaned register input or throws a 400 AppError. */
export function validateRegister(body = {}) {
  const name = String(body.name ?? '').trim();
  const email = String(body.email ?? '').trim().toLowerCase();
  const password = String(body.password ?? '');

  if (name.length < 2 || name.length > 60) throw new AppError('Name must be 2-60 characters', 400);
  if (!EMAIL_RE.test(email)) throw new AppError('Please provide a valid email address', 400);
  if (password.length < 8) throw new AppError('Password must be at least 8 characters', 400);
  if (password.length > 72) throw new AppError('Password must be at most 72 characters', 400); // bcrypt limit
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    throw new AppError('Password must contain at least one letter and one number', 400);
  }
  return { name, email, password };
}

export function validateLogin(body = {}) {
  const email = String(body.email ?? '').trim().toLowerCase();
  const password = String(body.password ?? '');
  if (!EMAIL_RE.test(email) || !password) throw new AppError('Email and password are required', 400);
  return { email, password };
}
