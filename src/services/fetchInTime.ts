/** On Android a request that gets no answer would wait for ever. */
const LONGEST_WAIT = 30_000;

/** `fetch`, given up after a while. */
export const fetchInTime = async (input: RequestInfo | URL, init?: RequestInit) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), LONGEST_WAIT);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
};
