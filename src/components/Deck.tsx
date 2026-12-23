import { AntDesign } from '@expo/vector-icons';
import type { ComponentProps, ReactNode } from 'react';
import { ActivityIndicator, Text, TouchableOpacity, View } from 'react-native';
import { useDeck } from '../hooks/useDeck';
import type { Network } from '../services/network';
import { styles } from '../styles/app.styles';
import { colors } from '../styles/theme';
import { CardStack } from './CardStack';

type RoundButtonProps = {
  label: string;
  icon: ComponentProps<typeof AntDesign>['name'];
  onPress: () => void;
  disabled?: boolean;
};

const RoundButton = ({ label, icon, onPress, disabled }: RoundButtonProps) => (
  <TouchableOpacity
    style={[styles.button, disabled && styles.buttonDisabled]}
    accessibilityRole="button"
    accessibilityLabel={label}
    accessibilityState={{ disabled }}
    disabled={disabled}
    onPress={onPress}>
    <AntDesign name={icon} size={24} color={colors.white} />
  </TouchableOpacity>
);

type DeckProps = {
  network: Network;
  includeReposts: boolean;
  round: number;
  review: number;
  isVisible: boolean;
  tabs: ReactNode;
  onOpenSettings: () => void;
  onReconnect: () => void;
};

export const Deck = ({
  network,
  includeReposts,
  round,
  review,
  isVisible,
  tabs,
  onOpenSettings,
  onReconnect,
}: DeckProps) => {
  const deck = useDeck(network, { includeReposts, round, review });
  const { posts, current, toDelete, isDeleting, error } = deck;
  const hasCards = current < posts.length;
  const isDone = !hasCards && !deck.isLoading && !error;

  // Hidden, it keeps what is decided and queued, but draws nothing.
  if (!isVisible) return null;

  const deleteButton = toDelete.length > 0 && (
    <TouchableOpacity
      style={[styles.deleteButton, isDeleting && styles.busy]}
      accessibilityRole="button"
      disabled={isDeleting}
      onPress={deck.deleteAll}>
      <Text style={styles.filledButtonText}>
        {isDeleting ? 'Deleting' : 'Delete'} {toDelete.length}{' '}
        {toDelete.length === 1 ? 'post' : 'posts'}
      </Text>
    </TouchableOpacity>
  );

  const renderEnd = () => {
    if (error) {
      const isDisconnected = error.reason === 'disconnected';
      return (
        <>
          <Text style={styles.message}>{error.message}</Text>
          <TouchableOpacity
            style={styles.filledButton}
            accessibilityRole="button"
            onPress={isDisconnected ? onReconnect : () => deck.load(posts.length === 0)}>
            <Text style={styles.filledButtonText}>
              {isDisconnected ? `Connect ${network.name}` : 'Try again'}
            </Text>
          </TouchableOpacity>
        </>
      );
    }
    if (deck.isLoading) {
      return <ActivityIndicator size="large" color={colors.primary} accessibilityLabel="Loading" />;
    }
    return (
      <>
        <Text style={styles.message}>Nothing left to review</Text>
        {deleteButton || (
          <TouchableOpacity
            style={styles.filledButton}
            accessibilityRole="button"
            onPress={() => deck.load(true)}>
            <Text style={styles.filledButtonText}>Check for new posts</Text>
          </TouchableOpacity>
        )}
      </>
    );
  };

  return (
    <View style={styles.deck}>
      <View style={styles.header}>
        {tabs}
        <View style={styles.headerActions}>
          {!isDone && deleteButton}
          <TouchableOpacity
            style={styles.settingsButton}
            accessibilityRole="button"
            accessibilityLabel="Settings"
            onPress={onOpenSettings}>
            <AntDesign name="setting" size={24} color={colors.textSecondary} />
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.cards}>
        {!hasCards && <View style={styles.end}>{renderEnd()}</View>}
        <CardStack posts={posts} decisions={deck.decisions} onDecide={deck.decide} />
      </View>

      <View style={styles.buttons}>
        <RoundButton label="Undo" icon="reload" disabled={!deck.canUndo} onPress={deck.undo} />
        <RoundButton
          label="Delete"
          icon="close"
          disabled={!hasCards}
          onPress={() => deck.decide('delete')}
        />
        <RoundButton
          label="Snooze"
          icon="arrow-down"
          disabled={!hasCards}
          onPress={() => deck.decide('snooze')}
        />
        <RoundButton
          label="Repost"
          icon="retweet"
          disabled={!hasCards}
          onPress={() => deck.decide('repost')}
        />
        <RoundButton
          label="Keep"
          icon="heart"
          disabled={!hasCards}
          onPress={() => deck.decide('keep')}
        />
      </View>
    </View>
  );
};
