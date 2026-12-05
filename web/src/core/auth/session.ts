const tokenKey = "fatness.accessToken";
const userKey = "fatness.user";
const sessionMaxAgeSeconds = 60 * 60 * 24 * 180;

export type User = {
  id: string;
  email: string;
  username: string | null;
  role?: "USER" | "ADMIN";
  onboardingCompletedAt: string | null;
};

function readCookie(key: string) {
  const prefix = `${key}=`;
  const value = document.cookie
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(prefix))
    ?.slice(prefix.length) ?? null;
  if (!value) return null;
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function writeCookie(key: string, value: string) {
  document.cookie = `${key}=${encodeURIComponent(value)}; Max-Age=${sessionMaxAgeSeconds}; Path=/; SameSite=Lax`;
}

function deleteCookie(key: string) {
  document.cookie = `${key}=; Max-Age=0; Path=/; SameSite=Lax`;
}

export function getToken() {
  const token = localStorage.getItem(tokenKey) ?? readCookie(tokenKey);
  if (token && !localStorage.getItem(tokenKey)) localStorage.setItem(tokenKey, token);
  return token;
}

export function getUser(): User | null {
  const value = localStorage.getItem(userKey) ?? readCookie(userKey);
  if (!value) return null;
  if (!localStorage.getItem(userKey)) localStorage.setItem(userKey, value);
  return JSON.parse(value) as User;
}

export function saveSession(accessToken: string, user: User) {
  const userJson = JSON.stringify(user);
  localStorage.setItem(tokenKey, accessToken);
  localStorage.setItem(userKey, userJson);
  writeCookie(tokenKey, accessToken);
  writeCookie(userKey, userJson);
}

export function clearSession() {
  localStorage.removeItem(tokenKey);
  localStorage.removeItem(userKey);
  deleteCookie(tokenKey);
  deleteCookie(userKey);
}
