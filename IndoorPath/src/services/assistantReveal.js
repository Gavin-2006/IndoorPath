const stepMs = 58;
const punctuationMs = 105;
const textUnit = /^(?:[东西]\d{4}|[A-Za-z0-9]+(?:[./–-][A-Za-z0-9]+)*|\r\n|[\s\S])/u;
const pauseAfter = /[。！？；\n]$/;

function nextFragment(text, limit) {
  let end = 0;
  for (let units = 0; end < text.length && units < limit; units++) {
    const [unit] = text.slice(end).match(textUnit);
    end += unit.length;
    if (pauseAfter.test(unit)) break;
  }
  return text.slice(0, end);
}

// Transport can deliver any number of deltas in one frame. Keep one cancellable
// display clock, and leave the actual request and its completion state independent.
export function createAssistantReveal({
  write,
  reducedMotion = () => false,
  schedule = setTimeout,
  unschedule = clearTimeout,
}) {
  let visible = "";
  let intended = "";
  let timer = null;
  let cancelled = false;
  let sealed = false;
  let complete = null;

  function clearTimer() {
    if (timer === null) return;
    unschedule(timer);
    timer = null;
  }

  function publish(text) {
    if (text === visible) return;
    visible = text;
    write(visible);
  }

  function settle(result) {
    const resolve = complete;
    complete = null;
    resolve?.(result);
  }

  function flush() {
    if (cancelled) return;
    clearTimer();
    publish(intended);
    settle(true);
  }

  function step() {
    timer = null;
    if (cancelled) return;
    if (reducedMotion()) {
      flush();
      return;
    }
    const rest = intended.slice(visible.length);
    if (!rest) {
      settle(true);
      return;
    }
    const fragment = nextFragment(rest, Math.max(2, Math.ceil(intended.length / 54)));
    publish(visible + fragment);
    if (complete && visible === intended) settle(true);
    else timer = schedule(step, pauseAfter.test(fragment) ? punctuationMs : stepMs);
  }

  return {
    append(text) {
      if (cancelled || sealed || !text) return;
      intended = (intended + text).trimStart();
      if (timer === null) step();
    },
    finish(text) {
      if (cancelled) return Promise.resolve(false);
      sealed = true;
      intended = text.trim();
      return new Promise((resolve) => {
        complete = resolve;
        // If validation replaced the model's reply, show the verified answer once.
        if (!intended.startsWith(visible) || reducedMotion() || intended === visible) {
          flush();
        } else if (timer === null) {
          step();
        }
      });
    },
    flush,
    stop() {
      cancelled = true;
      clearTimer();
      settle(false);
    },
  };
}
