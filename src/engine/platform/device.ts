/** Rough device class for copy and for features that only make sense on a phone or tablet. */
const mq = (q: string) => typeof matchMedia !== 'undefined' && matchMedia(q).matches;

/** Touch-first device (phone or tablet). iPadOS reports itself as a Mac, hence the touch-points check. */
export const isMobile = mq('(pointer: coarse)') && !mq('(hover: hover)') || /iPhone|iPad|iPod|Android/.test(navigator.userAgent);
export const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
/** Opened from the home-screen icon rather than a browser tab. */
export const isInstalled = mq('(display-mode: standalone)') || (navigator as { standalone?: boolean }).standalone === true;
/** iOS only delivers web notifications to a site added to the home screen. */
export const notifyNeedsInstall = isIOS && !isInstalled;
