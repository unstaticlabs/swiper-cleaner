import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useMemo, useState } from 'react';
import { StatusBar } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { configureReanimatedLogger } from 'react-native-reanimated';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { Deck } from './components/Deck';
import { type Settings, SettingsScreen } from './components/SettingsScreen';
import { STORAGE_KEYS } from './constants/storage';
import { BlueskyNetwork } from './services/bluesky';
import { forgetAllDecisions, loadDecisions } from './services/decisions';
import type { Accounts, Network, NetworkId } from './services/network';
import { XNetwork } from './services/x';
import { styles } from './styles/app.styles';

configureReanimatedLogger({
  strict: false,
});

const x = new XNetwork();
const bluesky = new BlueskyNetwork();
const networks: Network[] = [x, bluesky];

const DEFAULT_SETTINGS: Settings = { includeReposts: true, reviewInterval: 30 };

const restoreSettings = async (): Promise<Settings> => {
  const includeReposts = await AsyncStorage.getItem(STORAGE_KEYS.INCLUDE_REPOSTS);
  const reviewInterval = await AsyncStorage.getItem(STORAGE_KEYS.REVIEW_INTERVAL);
  return {
    includeReposts: includeReposts ? includeReposts === 'true' : DEFAULT_SETTINGS.includeReposts,
    reviewInterval: Number(reviewInterval) || DEFAULT_SETTINGS.reviewInterval,
  };
};

const restoreAccounts = async (): Promise<Accounts> => {
  const accounts: Accounts = {};
  for (const network of networks) {
    const handle = await network.restore();
    if (handle) accounts[network.id] = handle;
  }
  return accounts;
};

const App = () => {
  const [accounts, setAccounts] = useState<Accounts | null>(null);
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  // What the deck uses: a changed setting reaches it when the settings close.
  const [applied, setApplied] = useState(DEFAULT_SETTINGS);
  const [review, setReview] = useState(0);
  const [round, setRound] = useState(0);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [reconnecting, setReconnecting] = useState<NetworkId | null>(null);

  useEffect(() => {
    const start = async () => {
      const restored = await restoreSettings();
      await loadDecisions(restored.reviewInterval);
      setSettings(restored);
      setApplied(restored);
      setAccounts(await restoreAccounts());
    };
    start();
  }, []);

  // Another list restarts the deck.
  const connected = useMemo(() => networks.filter(({ id }) => accounts?.[id]), [accounts]);
  const showsSettings = isSettingsOpen || connected.length === 0;

  const openSettings = (toReconnect: NetworkId | null = null) => {
    setReconnecting(toReconnect);
    setIsSettingsOpen(true);
  };

  const closeSettings = async ({ reviewAgain = false } = {}) => {
    const { includeReposts, reviewInterval } = settings;
    const isChanged =
      includeReposts !== applied.includeReposts || reviewInterval !== applied.reviewInterval;
    if (reviewAgain) await forgetAllDecisions();
    if (isChanged) {
      await AsyncStorage.setItem(STORAGE_KEYS.INCLUDE_REPOSTS, String(includeReposts));
      await AsyncStorage.setItem(STORAGE_KEYS.REVIEW_INTERVAL, String(reviewInterval));
      await loadDecisions(reviewInterval);
      setApplied(settings);
      setRound(round + 1);
    }
    if (reviewAgain) setReview(review + 1);
    setIsSettingsOpen(false);
  };

  const addAccount = async (id: NetworkId, handle: string) => {
    await closeSettings();
    setAccounts(previous => ({ ...previous, [id]: handle }));
  };

  const connectBluesky = async (handle: string, appPassword: string) => {
    await addAccount('bluesky', await bluesky.connect(handle, appPassword));
  };

  const connectX = async (clientId: string) => {
    const handle = await x.connect(clientId);
    if (handle) await addAccount('x', handle);
  };

  const disconnect = async (id: NetworkId) => {
    setAccounts(previous => ({ ...previous, [id]: undefined }));
    await networks.find(network => network.id === id)?.disconnect();
  };

  return (
    <SafeAreaProvider>
      <GestureHandlerRootView style={styles.container}>
        <StatusBar barStyle="dark-content" />
        <SafeAreaView style={styles.container}>
          {accounts && connected.length > 0 && (
            <Deck
              networks={connected}
              accounts={accounts}
              includeReposts={applied.includeReposts}
              review={review}
              round={round}
              isVisible={!showsSettings}
              onOpenSettings={() => openSettings()}
              onReconnect={openSettings}
            />
          )}
          {accounts && showsSettings && (
            <SettingsScreen
              networks={networks}
              accounts={accounts}
              settings={settings}
              reconnecting={reconnecting}
              xClientId={x.clientId}
              onConnectBluesky={connectBluesky}
              onConnectX={connectX}
              onDisconnect={disconnect}
              onChange={setSettings}
              onReviewAgain={() => closeSettings({ reviewAgain: true })}
              onClose={() => closeSettings()}
            />
          )}
        </SafeAreaView>
      </GestureHandlerRootView>
    </SafeAreaProvider>
  );
};

export default App;
