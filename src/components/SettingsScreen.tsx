import { AntDesign } from '@expo/vector-icons';
import { Picker } from '@react-native-picker/picker';
import { type ComponentProps, useEffect, useState } from 'react';
import {
  Alert,
  BackHandler,
  Keyboard,
  KeyboardAvoidingView,
  Linking,
  ScrollView,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { type Accounts, type Network, type NetworkId, toNetworkError } from '../services/network';
import { X_CALLBACK_URL } from '../services/x';
import { styles } from '../styles/settings.styles';
import { colors } from '../styles/theme';
import { NetworkIcon } from './NetworkIcon';

const DAYS_OPTIONS = Array.from({ length: 365 }, (_, i) => i + 1);

export type Settings = { includeReposts: boolean; reviewInterval: number };

const Link = ({ label, url }: { label: string; url: string }) => (
  <TouchableOpacity accessibilityRole="link" onPress={() => Linking.openURL(url)}>
    <Text style={styles.link}>{label}</Text>
  </TouchableOpacity>
);

const Field = ({ label, ...input }: { label: string } & ComponentProps<typeof TextInput>) => (
  <View>
    <Text style={styles.label}>{label}</Text>
    <TextInput
      style={styles.input}
      accessibilityLabel={label}
      placeholderTextColor={colors.textTertiary}
      autoCapitalize="none"
      autoCorrect={false}
      {...input}
    />
  </View>
);

type ConnectButtonProps = { name: string; isReady: boolean; onConnect: () => Promise<void> };

const ConnectButton = ({ name, isReady, onConnect }: ConnectButtonProps) => {
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState('');

  const connect = async () => {
    Keyboard.dismiss();
    setIsBusy(true);
    setError('');
    try {
      await onConnect();
    } catch (failure) {
      setError(toNetworkError(failure).message);
      setIsBusy(false);
      return;
    }
    setIsBusy(false);
  };

  return (
    <>
      {!!error && (
        <Text style={styles.error} accessibilityRole="alert">
          {error}
        </Text>
      )}
      <TouchableOpacity
        style={[styles.connectButton, (!isReady || isBusy) && styles.disabled]}
        accessibilityRole="button"
        disabled={!isReady || isBusy}
        onPress={connect}>
        <Text style={styles.connectButtonText}>{isBusy ? 'Connecting' : `Connect ${name}`}</Text>
      </TouchableOpacity>
    </>
  );
};

type ConnectBluesky = (handle: string, appPassword: string) => Promise<void>;

const BlueskyForm = ({ onConnect }: { onConnect: ConnectBluesky }) => {
  const [handle, setHandle] = useState('');
  const [appPassword, setAppPassword] = useState('');
  return (
    <View style={styles.form}>
      <Field
        label="Handle"
        value={handle}
        onChangeText={setHandle}
        placeholder="alice.bsky.social"
      />
      <Field
        label="App password"
        value={appPassword}
        onChangeText={setAppPassword}
        secureTextEntry
      />
      <Link label="Create an app password" url="https://bsky.app/settings/app-passwords" />
      <ConnectButton
        name="Bluesky"
        isReady={!!handle.trim() && !!appPassword.trim()}
        onConnect={() => onConnect(handle.trim().replace(/^@/, ''), appPassword.trim())}
      />
    </View>
  );
};

type XFormProps = { knownClientId: string; onConnect: (clientId: string) => Promise<void> };

const XForm = ({ knownClientId, onConnect }: XFormProps) => {
  const [clientId, setClientId] = useState(knownClientId);
  return (
    <View style={styles.form}>
      <Text style={styles.text}>
        X only lets an app in through your own developer account, and charges it for each post
        loaded, deleted or reposted.
      </Text>
      <Text style={styles.text}>
        Create a native app there, allowed to read and write, with this callback URL:
      </Text>
      <Text style={styles.code} selectable>
        {X_CALLBACK_URL}
      </Text>
      <Link label="Open the X developer console" url="https://console.x.com" />
      <Field label="Client ID" value={clientId} onChangeText={setClientId} />
      <ConnectButton
        name="X"
        isReady={!!clientId.trim()}
        onConnect={() => onConnect(clientId.trim())}
      />
    </View>
  );
};

type SettingsScreenProps = {
  networks: Network[];
  accounts: Accounts;
  settings: Settings;
  /** The network that signed the user out: its form is open. */
  reconnecting: NetworkId | null;
  xClientId: string;
  onConnectBluesky: ConnectBluesky;
  onConnectX: (clientId: string) => Promise<void>;
  onDisconnect: (id: NetworkId) => void;
  onChange: (settings: Settings) => void;
  onReviewAgain: () => void;
  onClose: () => void;
};

export const SettingsScreen = ({
  networks,
  accounts,
  settings,
  reconnecting,
  xClientId,
  onConnectBluesky,
  onConnectX,
  onDisconnect,
  onChange,
  onReviewAgain,
  onClose,
}: SettingsScreenProps) => {
  const [openForm, setOpenForm] = useState(reconnecting);
  const hasAccount = Object.values(accounts).some(Boolean);

  useEffect(() => {
    if (!hasAccount) return undefined;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => subscription.remove();
  }, [hasAccount, onClose]);

  const confirmDisconnect = ({ id, name }: Network) =>
    Alert.alert(`Disconnect ${name}?`, undefined, [
      { text: 'Cancel', style: 'cancel' },
      { text: `Disconnect ${name}`, style: 'destructive', onPress: () => onDisconnect(id) },
    ]);

  const renderNetwork = (network: Network) => {
    const { id, name } = network;
    const handle = accounts[id];
    const isOpen = openForm === id;
    const action = isOpen ? 'Close' : handle ? 'Disconnect' : 'Connect';
    return (
      <View key={id}>
        <TouchableOpacity
          style={styles.row}
          accessibilityRole="button"
          accessibilityLabel={`${action} ${name}${handle ? `, ${handle}` : ''}`}
          onPress={() =>
            isOpen || !handle ? setOpenForm(isOpen ? null : id) : confirmDisconnect(network)
          }>
          <NetworkIcon id={id} size={22} />
          <Text style={styles.account} numberOfLines={1}>
            {handle ? `@${handle}` : name}
          </Text>
          <Text style={styles.action}>{action}</Text>
        </TouchableOpacity>
        {isOpen && id === 'bluesky' && <BlueskyForm onConnect={onConnectBluesky} />}
        {isOpen && id === 'x' && <XForm knownClientId={xClientId} onConnect={onConnectX} />}
      </View>
    );
  };

  return (
    <KeyboardAvoidingView style={styles.container} behavior="padding">
      <View style={styles.header}>
        {hasAccount && (
          <TouchableOpacity
            style={styles.backButton}
            accessibilityRole="button"
            accessibilityLabel="Back"
            onPress={onClose}>
            <AntDesign name="arrow-left" size={24} color={colors.textSecondary} />
            <Text style={styles.backButtonText}>Back</Text>
          </TouchableOpacity>
        )}
      </View>

      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View>{networks.map(renderNetwork)}</View>

        {hasAccount && (
          <View>
            <View style={styles.row}>
              <Text style={styles.setting}>Include reposts</Text>
              <Switch
                style={styles.switch}
                accessibilityLabel="Include reposts"
                value={settings.includeReposts}
                onValueChange={includeReposts => onChange({ ...settings, includeReposts })}
                trackColor={{ false: colors.switchTrackOff, true: colors.primary }}
                thumbColor={colors.white}
              />
            </View>
            <View style={styles.row}>
              <Text style={styles.setting}>Review a post again after</Text>
              <View style={styles.pickerContainer}>
                <Picker
                  accessibilityLabel="Review a post again after"
                  selectedValue={settings.reviewInterval}
                  onValueChange={reviewInterval => onChange({ ...settings, reviewInterval })}
                  style={styles.picker}
                  dropdownIconColor={colors.textSecondary}
                  itemStyle={styles.pickerItem}>
                  {DAYS_OPTIONS.map(days => (
                    <Picker.Item
                      key={days}
                      label={days === 1 ? '1 day' : `${days} days`}
                      value={days}
                    />
                  ))}
                </Picker>
              </View>
            </View>
            <TouchableOpacity style={styles.row} accessibilityRole="button" onPress={onReviewAgain}>
              <Text style={styles.action}>Review every post again now</Text>
            </TouchableOpacity>
            {accounts.x && <Text style={styles.text}>X charges for loading its posts again.</Text>}
          </View>
        )}

        <View style={styles.footer}>
          <Link label="Privacy" url="https://unstaticlabs.com/privacy/" />
          <Link
            label="Open source"
            url="https://github.com/unstaticlabs/swiper-cleaner/blob/main/LICENSE"
          />
          <Link label="Support" url="mailto:swipercleaner@unstaticlabs.com" />
          <Link
            label="Donate"
            url="https://polar.sh/smashchats/products/85592438-13d5-4310-ab04-bc77aa9adc69"
          />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
};
