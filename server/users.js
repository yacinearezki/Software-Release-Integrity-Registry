import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { dataDir } from './storage.js';

function usersPath() {
  return path.join(dataDir(), 'users.json');
}

// scrypt password hashing: salt stored alongside, constant-time comparison
export function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, 64);
  return salt.toString('hex') + ':' + hash.toString('hex');
}

export function verifyPassword(password, stored) {
  const [saltHex, hashHex] = String(stored).split(':');
  if (!saltHex || !hashHex) return false;
  const hash = crypto.scryptSync(password, Buffer.from(saltHex, 'hex'), 64);
  const expected = Buffer.from(hashHex, 'hex');
  return hash.length === expected.length && crypto.timingSafeEqual(hash, expected);
}

export function loadUsers() {
  const file = usersPath();
  if (!fs.existsSync(file)) return [];
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

export function saveUsers(users) {
  fs.mkdirSync(path.dirname(usersPath()), { recursive: true });
  fs.writeFileSync(usersPath(), JSON.stringify(users, null, 2));
}

export function getUser(username) {
  return loadUsers().find((u) => u.username === username) || null;
}
