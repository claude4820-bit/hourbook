// Google sign-in opens a small Google window. Some places can't open one, so the gate says where to go instead.

const IN_APP = /FBAN|FBAV|FB_IAB|Instagram|Snapchat|Line\/|LinkedInApp|GSA\/|Twitter|MicroMessenger|TikTok|musical_ly|Messenger|WhatsApp|; wv\)/i;

/** 'home' for an iPhone home-screen icon, 'app' for a browser inside another app, else null. */
export function signInPlace(ua = '', standalone = false) {
  if (standalone) return 'home';
  if (IN_APP.test(ua)) return 'app';
  return null;
}

/** What to tell the player when the Google window couldn't open or sign-in failed. */
export function signInError(code = '') {
  if (code === 'auth/unauthorized-domain') return 'Sign-in isn\'t allowed on this web address yet.';
  if (code === 'auth/popup-blocked') return 'The Google window was blocked. Tap Sign in again, and if it keeps happening, open Hourbook in Safari or Chrome.';
  if (code === 'auth/operation-not-supported-in-this-environment') return 'Sign-in can\'t open here. Open Hourbook in Safari or Chrome and tap Sign in.';
  return 'Sign-in didn\'t finish. Try again.';
}
