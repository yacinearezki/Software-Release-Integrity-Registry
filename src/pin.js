const KEY = 'registry-pinned-sth';

// the pin is public data. if an attacker edits it, consistency checks can only
// get stricter, so localStorage is the right place, unlike the session cookie
export const pinStore = {
  get() {
    try {
      return JSON.parse(localStorage.getItem(KEY));
    } catch {
      return null;
    }
  },
  set(sth) {
    localStorage.setItem(KEY, JSON.stringify(sth));
  },
  clear() {
    localStorage.removeItem(KEY);
  },
};
