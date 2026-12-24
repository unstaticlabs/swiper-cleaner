import AsyncStorage from '@react-native-async-storage/async-storage';
import { STORAGE_KEYS } from '../constants/storage';

const DAY = 24 * 60 * 60 * 1000;

/** The posts already reviewed, on every network. */
const reviewed = new Set<string>();

const toStorageKey = (key: string) => STORAGE_KEYS.DECISION_PREFIX + key;

const readStorageKeys = async () =>
  (await AsyncStorage.getAllKeys()).filter(key => key.startsWith(STORAGE_KEYS.DECISION_PREFIX));

/** Reads the decisions, and forgets those older than the review interval, in days. */
export async function loadDecisions(reviewInterval: number) {
  const expired: string[] = [];
  reviewed.clear();
  for (const [storageKey, date] of await AsyncStorage.multiGet(await readStorageKeys())) {
    if (Date.now() - Date.parse(date ?? '') < reviewInterval * DAY) {
      reviewed.add(storageKey.slice(STORAGE_KEYS.DECISION_PREFIX.length));
    } else {
      expired.push(storageKey);
    }
  }
  if (expired.length > 0) await AsyncStorage.multiRemove(expired);
}

export const isReviewed = (key: string) => reviewed.has(key);

export async function markReviewed(...keys: string[]) {
  const now = new Date().toISOString();
  for (const key of keys) reviewed.add(key);
  await AsyncStorage.multiSet(keys.map(key => [toStorageKey(key), now]));
}

export async function forgetDecisions(...keys: string[]) {
  for (const key of keys) reviewed.delete(key);
  await AsyncStorage.multiRemove(keys.map(toStorageKey));
}

export async function forgetAllDecisions() {
  reviewed.clear();
  await AsyncStorage.multiRemove(await readStorageKeys());
}
