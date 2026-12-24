# Swiper Cleaner

A mobile app to review your own posts and reposts on X and Bluesky, one card at a time: delete, keep, repost or snooze with a swipe.
Built with React Native and Expo.

<p>
  <img src="docs/both.png" width="240" alt="A post published on X and Bluesky, on one card with the counts of each" />
  <img src="docs/delete.png" width="240" alt="The same card dragged to the left, under the word Delete" />
  <img src="docs/settings.png" width="240" alt="The settings on Android, with both accounts connected" />
</p>

## Features

- **X and Bluesky together**: connect one or both, and review them in one list, from the newest post to the oldest. A post you published on both is one card, and what you decide applies to both
- **Intuitive Swipe Controls**:
  - 👈 Left: Delete post/repost
  - 👉 Right: Keep post (no action)
  - 👆 Up: Repost now
  - 👋 Down: Snooze (move to end of queue)
- **Smart Review System**:
  - Configurable review intervals
  - Option to include/exclude reposts
  - Progress tracking across sessions
- **Privacy-Focused**:
  - No backend server
  - The app talks directly to X and Bluesky
  - Access is kept in the phone's keychain, and decisions on the phone
- **Developer-Friendly**:
  - Ready-to-use Dev Container
  - Complete TypeScript support
  - Hot reload enabled

## Prerequisites

- Node.js 22.18 or higher
- Docker (if using the Dev Container)
- A Bluesky account and an app password, or an X account and an X developer account

## Running the App

1. Install dependencies:

   ```bash
   yarn
   ```

2. Start the Metro bundler:

   ```bash
   yarn start
   ```

3. Run on your preferred platform:
   ```bash
   yarn run android  # For Android
   yarn run ios      # For iOS (macOS only)
   ```

## Connecting X

X has no app passwords, and charges the developer account of the app for every post loaded, deleted or reposted. So you bring your own:

1. Sign in to the [X developer console](https://console.x.com) with the account to review, and add credits.
2. Create an app. In its authentication settings, choose "Native App", the "Read and write" permission, and `swipercleaner://callback` as the callback URL.
3. Copy its Client ID into the settings of Swiper Cleaner. There is no secret to copy.

To keep the bill low, the app remembers which posts it has already loaded, and only loads the new ones and those left to review. [Prices](https://docs.x.com/x-api/getting-started/pricing) are lower for your own posts when the same account owns the app.

X only gives access to your 3,200 most recent posts, and allows 50 deletions and 50 reposts every 15 minutes. When a limit is reached, the posts left to delete stay in the queue.

## Posts on Both Networks

A post and its copy on the other network share a card when they have the same text and were published less than 12 hours apart, or less than 2 hours apart when a name or a link differs. Either both have pictures or neither has. When several posts could be the copy, each keeps its own card. Answers, quotes and reposts always keep their own.

## Trying the App Without an Account

`dev/networks.mjs` stands in for X and Bluesky on your computer, with made-up posts. It costs nothing and deletes nothing real.

```bash
node dev/networks.mjs
```

In another terminal:

```bash
EXPO_PUBLIC_X_SITE_URL=http://localhost:8094 \
EXPO_PUBLIC_X_API_URL=http://localhost:8094 \
EXPO_PUBLIC_BLUESKY_URL=http://localhost:8094 \
yarn start
```

On an Android phone connected by USB, run `adb reverse tcp:8094 tcp:8094` first.

Use any Client ID for X. For Bluesky, use the handle `alice.test` and the app password `test-app-password`.

It prints each request and what X would charge. Open `http://localhost:8094/expire` to end the access to X early, and `http://localhost:8094/down` to stop X, then to start it again.

## Tests

```bash
yarn test
```

## Using the Dev Container

This project includes a Dev Container configuration with:

1. Android SDK and platform tools
2. Node.js & Yarn
3. Watchman for file watching

To use with VS Code:

1. Install the "Dev Containers" extension
2. Open the folder in VS Code
3. When prompted, select "Reopen in Container"
4. Wait for container initialization and dependency installation

For physical device testing over WiFi, see [.devcontainer/README.md](.devcontainer/README.md).

## Project Structure

- `src/`
  - `App.tsx` – Connected accounts, settings and the deck on screen
  - `components/` – The deck, its cards and the settings
  - `hooks/` – The posts to review and what is decided about them
  - `services/` – X and Bluesky behind the same interface (`network.ts`), and what the phone remembers
  - `styles/` – Styled components and theme
  - `types/` – TypeScript definitions
- `dev/` – Local stand-in for X and Bluesky
- `.devcontainer/` – Development environment configuration
- `App.js` – Entry point

## Releasing

Follow this guide: https://docs.expo.dev/guides/local-app-production

### Releasing for Android

- Fetch the keystore from Vaultwarden. Place the file in `android/app/`.
- Edit `~/.gradle/gradle.properties` to add the keystore password:
  ```ini
  SWIPER_CLEANER_UPLOAD_STORE_FILE=swiper-cleaner-upload-key.keystore
  SWIPER_CLEANER_UPLOAD_KEY_ALIAS=swiper-cleaner-key
  SWIPER_CLEANER_UPLOAD_STORE_PASSWORD=******
  SWIPER_CLEANER_UPLOAD_KEY_PASSWORD=******
  ```

```bash
rm ./android/app/build/outputs/bundle/release/app-release.aab
cd android
./gradlew app:bundleRelease
cd -
open ./android/app/build/outputs/bundle/release/
```

This will have created `app-release.aab` in `android/app/build/outputs/bundle/release/` directory.

- [Create a new alpha/internal release](https://play.google.com/console/u/0/developers/9150193425219657230/app/4975439535227823261/tracks/4701409895824290687/create)

### Releasing for iOS

Open Xcode:

```bash
xed ios
```

- Select the target "Swipercleaner" and click on the play button.
- Menubar: Product > Archive
- Select "Swipercleaner" and click on "Distribute App"

## License

This project is provided under the MIT License. See [LICENSE](LICENSE) for details.

## Acknowledgments

- Originally forked from [Skipperlla/rn-swiper-list](https://github.com/Skipperlla/rn-swiper-list)
- Dev container based on [thyrlian/android-sdk-vnc](https://hub.docker.com/r/thyrlian/android-sdk-vnc/)
