const tokenKey = "fatness.accessToken";
const userKey = "fatness.user";

export type User = { id: string; email: string; role?: "USER" | "ADMIN" };

export function getToken() {
  return localStorage.getItem(tokenKey);
}

export function getUser(): User | null {
  const value = localStorage.getItem(userKey);
  return value ? (JSON.parse(value) as User) : null;
}

export function saveSession(accessToken: string, user: User) {
  localStorage.setItem(tokenKey, accessToken);
  localStorage.setItem(userKey, JSON.stringify(user));
}

export function clearSession() {
  localStorage.removeItem(tokenKey);
  localStorage.removeItem(userKey);
}
