import { AntDesign } from '@expo/vector-icons';
import type { ComponentProps } from 'react';
import { ActivityIndicator, Text, TouchableOpacity, View } from 'react-native';
import { useDeck } from '../hooks/useDeck';
import type { Accounts, Network, NetworkId } from '../services/network';
import { styles } from '../styles/app.styles';
import { colors } from '../styles/theme';
import { CardStack } from './CardStack';
import { ProblemList } from './ProblemList';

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
  networks: Network[];
  accounts: Accounts;
  includeReposts: boolean;
  round: number;
  review: number;
  isVisible: boolean;
  onOpenSettings: () => void;
  onReconnect: (id: NetworkId) => void;
};

export const Deck = ({
  networks,
  accounts,
  includeReposts,
  round,
  review,
  isVisible,
  onOpenSettings,
  onReconnect,
}: DeckProps) => {
  const deck = useDeck({ networks, accounts, includeReposts, round, review });
  const { cards, current, toDelete, isDeleting, problems } = deck;
  const hasCards = current < cards.length;
  const hasProblems = Object.keys(problems).length > 0;
  const isDone = !hasCards && !deck.isLoading && !hasProblems;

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

  const renderProblems = () => (
    <ProblemList
      networks={networks}
      problems={problems}
      isAboveCards={hasCards}
      onReconnect={onReconnect}
      onRetry={() => deck.load({ retry: true })}
    />
  );

  const renderEnd = () => {
    if (hasProblems) return renderProblems();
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
            onPress={() => deck.load({ restart: true })}>
            <Text style={styles.filledButtonText}>Check for new posts</Text>
          </TouchableOpacity>
        )}
      </>
    );
  };

  return (
    <View style={styles.deck}>
      <View style={styles.header}>
        {!isDone && deleteButton}
        <TouchableOpacity
          style={styles.settingsButton}
          accessibilityRole="button"
          accessibilityLabel="Settings"
          onPress={onOpenSettings}>
          <AntDesign name="setting" size={24} color={colors.textSecondary} />
        </TouchableOpacity>
      </View>

      {hasCards && hasProblems && renderProblems()}

      <View style={styles.cards}>
        {!hasCards && <View style={styles.end}>{renderEnd()}</View>}
        <CardStack cards={cards} decisions={deck.decisions} onDecide={deck.decide} />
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
