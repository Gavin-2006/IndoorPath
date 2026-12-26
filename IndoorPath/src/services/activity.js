export const idleTimeout = 8 * 60 * 60 * 1000;

// Only gestures count. Focus, mouse movement, page loads and API polling do not.
export function listenForActivity(callback) {
  const events = ["pointerdown", "keydown", "input", "wheel", "click"];
  function activity(event) {
    if (event.isTrusted && !document.hidden) callback();
  }
  for (const name of events)
    document.addEventListener(name, activity, { capture: true, passive: true });
  return () => {
    for (const name of events) document.removeEventListener(name, activity, true);
  };
}
