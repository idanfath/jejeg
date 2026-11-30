export type NotifyPermission = NotificationPermission | 'unsupported';

export const notifyPermission = (): NotifyPermission => ('Notification' in window ? Notification.permission : 'unsupported');

export async function askNotify(): Promise<NotifyPermission> {
  if (!('Notification' in window)) return 'unsupported';
  return Notification.requestPermission();
}

export async function notify(title: string, body: string, tag: string) {
  if (notifyPermission() !== 'granted') return false;
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) { await reg.showNotification(title, { body, tag, icon: '/icon-192.png', silent: true }); return true; }
  } catch { /* fall through */ }
  try { new Notification(title, { body, tag, icon: '/icon-192.png', silent: true }); return true; } catch { return false; }
}
