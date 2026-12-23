import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';
import { StatusBar } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { configureReanimatedLogger } from 'react-native-reanimated';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { Deck } from './components/Deck';
import { NetworkTabs } from './components/NetworkTabs';
import { type Accounts, type Settings, SettingsScreen } from './components/SettingsScreen';
import { STORAGE_KEYS } from './constants/storage';
import { BlueskyNetwork } from './services/bluesky';
import { forgetAllDecisions, loadDecisions } from './services/decisions';
import type { Network, NetworkId } from './services/network';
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
  // What the decks use: a changed setting reaches them when the settings close.
  const [applied, setApplied] = useState(DEFAULT_SETTINGS);
  const [selected, setSelected] = useState<NetworkId>('bluesky');
  const [opened, setOpened] = useState<NetworkId[]>([]);
  const [review, setReview] = useState(0);
  const [rounds, setRounds] = useState<Record<NetworkId, number>>({ x: 0, bluesky: 0 });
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

  const connected = networks.filter(({ id }) => accounts?.[id]);
  const active = connected.find(({ id }) => id === selected) ?? connected[0];

  const showsSettings = isSettingsOpen || !active;

  const select = (id: NetworkId) => {
    if (active) setOpened([...opened, active.id]);
    setSelected(id);
  };

  const openSettings = (toReconnect: NetworkId | null = null) => {
    setReconnecting(toReconnect);
    setIsSettingsOpen(true);
  };

  const restart = (...ids: NetworkId[]) =>
    setRounds(previous => {
      const next = { ...previous };
      for (const id of ids) next[id] += 1;
      return next;
    });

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
      restart('x', 'bluesky');
    }
    if (reviewAgain) setReview(review + 1);
    setIsSettingsOpen(false);
  };

  const addAccount = async (id: NetworkId, handle: string) => {
    await closeSettings();
    setAccounts(previous => ({ ...previous, [id]: handle }));
    restart(id);
    select(id);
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
    setOpened(opened.filter(other => other !== id));
    await networks.find(network => network.id === id)?.disconnect();
  };

  return (
    <SafeAreaProvider>
      <GestureHandlerRootView style={styles.container}>
        <StatusBar barStyle="dark-content" />
        <SafeAreaView style={styles.container}>
          {connected
            .filter(({ id }) => id === active?.id || opened.includes(id))
            .map(network => (
              <Deck
                // Another account has its own cards and its own posts to delete.
                key={`${network.id}:${accounts?.[network.id]}`}
                network={network}
                includeReposts={applied.includeReposts}
                review={review}
                round={rounds[network.id]}
                isVisible={network === active && !showsSettings}
                tabs={<NetworkTabs networks={connected} selected={network.id} onSelect={select} />}
                onOpenSettings={() => openSettings()}
                onReconnect={() => openSettings(network.id)}
              />
            ))}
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
