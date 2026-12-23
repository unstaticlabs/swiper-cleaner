import { TouchableOpacity, View } from 'react-native';
import type { Network, NetworkId } from '../services/network';
import { styles } from '../styles/app.styles';
import { NetworkIcon } from './NetworkIcon';

type NetworkTabsProps = {
  networks: Network[];
  selected: NetworkId;
  onSelect: (id: NetworkId) => void;
};

/** Switches between the connected networks. */
export const NetworkTabs = ({ networks, selected, onSelect }: NetworkTabsProps) => (
  <View style={styles.tabs} accessibilityRole="tablist">
    {networks.map(({ id, name }) => (
      <TouchableOpacity
        key={id}
        style={[styles.tab, id === selected && styles.tabSelected]}
        accessibilityRole="tab"
        accessibilityLabel={name}
        accessibilityState={{ selected: id === selected }}
        onPress={() => onSelect(id)}>
        <NetworkIcon id={id} size={20} />
      </TouchableOpacity>
    ))}
  </View>
);
