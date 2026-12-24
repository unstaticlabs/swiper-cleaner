/** On Android a request that gets no answer would wait for ever. */
const LONGEST_WAIT = 30_000;

/** Stops waiting for an answer after a while. */
export const inTime = async <T>(answer: Promise<T>): Promise<T> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const tooLate = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('No answer in time.')), LONGEST_WAIT);
  });
  try {
    return await Promise.race([answer, tooLate]);
  } finally {
    clearTimeout(timer);
  }
};

/** `fetch`, given up after a while. The time also covers the reading of the answer. */
export const fetchInTime = (input: RequestInfo | URL, init?: RequestInit) => {
  const controller = new AbortController();
  setTimeout(() => controller.abort(), LONGEST_WAIT);
  return fetch(input, { ...init, signal: controller.signal });
};
