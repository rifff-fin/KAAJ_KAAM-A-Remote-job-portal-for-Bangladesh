// src/utils/activity.js
//
// When did the person last do something on this page? api.js uses it to mark
// requests the page sends by itself (notification polling, live updates) as
// background, so an unattended tab can't keep its own session alive.

const ACTIVE_WINDOW_MS = 5000;
const EVENTS = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart', 'scroll'];

let lastActivity = Date.now(); // opening or reloading the page is an action
const listeners = new Set();

export const markActivity = () => {
  lastActivity = Date.now();
  listeners.forEach((fn) => fn());
};

export const isUserActive = () => Date.now() - lastActivity < ACTIVE_WINDOW_MS;

export const onActivity = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

EVENTS.forEach((name) => window.addEventListener(name, markActivity, { passive: true, capture: true }));
