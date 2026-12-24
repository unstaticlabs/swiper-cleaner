import { Text, TouchableOpacity, View } from 'react-native';
import type { Problems } from '../services/feed';
import { joinMessages, type Network, type NetworkId } from '../services/network';
import { styles } from '../styles/app.styles';

type ProblemListProps = {
  networks: Network[];
  problems: Problems;
  /** Above the cards of another network, instead of alone on the screen. */
  isAboveCards: boolean;
  onReconnect: (id: NetworkId) => void;
  onRetry: () => void;
};

/** Why the posts of a network are missing, and what to do about it. */
export const ProblemList = ({
  networks,
  problems,
  isAboveCards,
  onReconnect,
  onRetry,
}: ProblemListProps) => {
  const actions = networks
    .filter(({ id }) => problems[id]?.reason === 'disconnected')
    .map(({ id, name }) => ({ label: `Connect ${name}`, onPress: () => onReconnect(id) }));
  if (Object.values(problems).some(({ reason }) => reason !== 'disconnected')) {
    actions.push({ label: 'Try again', onPress: onRetry });
  }
  return (
    <View style={isAboveCards ? styles.notice : styles.problems}>
      <Text style={isAboveCards ? styles.noticeText : styles.message} accessibilityRole="alert">
        {joinMessages(networks, Object.values(problems))}
      </Text>
      {actions.map(({ label, onPress }) => (
        <TouchableOpacity
          key={label}
          style={isAboveCards ? styles.noticeButton : styles.filledButton}
          accessibilityRole="button"
          onPress={onPress}>
          <Text style={isAboveCards ? styles.noticeButtonText : styles.filledButtonText}>
            {label}
          </Text>
        </TouchableOpacity>
      ))}
    </View>
  );
};
