/** Names kept from the first version, when Bluesky was the only network, so nobody loses anything. */
export const STORAGE_KEYS = {
  BLUESKY_HANDLE: '@bluesky_username',
  INCLUDE_REPOSTS: '@bluesky_show_reposts',
  REVIEW_INTERVAL: '@bluesky_review_interval',
  DECISION_PREFIX: '@bluesky_triaged:',
  X_SEEN_PREFIX: '@x_seen:',
};

/** Kept in the keychain, which refuses the "@" of the names above. */
export const SECRET_KEYS = {
  BLUESKY_APP_PASSWORD: 'bluesky_app_password',
  X_SESSION: 'x_session',
};

/** Where the first version kept the app password. */
export const OLD_APP_PASSWORD_KEY = '@bluesky_app_password';
