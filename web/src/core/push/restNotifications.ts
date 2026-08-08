import { fetchPushPublicKey, savePushSubscription } from "../api/client";

export function supportsPushNotifications() {
  return "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

function decodeApplicationServerKey(value: string) {
  const padding = "=".repeat((4 - value.length % 4) % 4);
  const base64 = (value + padding).replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
}

export async function hasRestNotificationSubscription() {
  if (!supportsPushNotifications() || Notification.permission !== "granted") return false;
  try {
    const registration = await navigator.serviceWorker.ready;
    return Boolean(await registration.pushManager.getSubscription());
  } catch {
    return false;
  }
}

export async function enableRestNotifications() {
  if (!supportsPushNotifications()) throw new Error("Push-Benachrichtigungen werden auf diesem Gerät nicht unterstützt.");
  const permission = await Notification.requestPermission();
  if (permission !== "granted") throw new Error("Benachrichtigungen wurden nicht erlaubt.");

  const [registration, publicKey] = await Promise.all([
    navigator.serviceWorker.ready,
    fetchPushPublicKey()
  ]);
  const existing = await registration.pushManager.getSubscription();
  const subscription = existing ?? await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: decodeApplicationServerKey(publicKey)
  });
  await savePushSubscription(subscription.toJSON());
}
