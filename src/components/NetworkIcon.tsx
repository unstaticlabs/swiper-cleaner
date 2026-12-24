import { FontAwesome6 } from '@expo/vector-icons';
import { cardStyles } from '../styles/card.styles';
import { colors } from '../styles/theme';
import type { NetworkId } from '../services/network';

const ICONS = {
  bluesky: { name: 'bluesky', label: 'Bluesky', color: colors.bluesky },
  x: { name: 'x-twitter', label: 'X', color: colors.black },
} as const;

export const NetworkIcon = ({ id, size }: { id: NetworkId; size: number }) => (
  <FontAwesome6
    name={ICONS[id].name}
    size={size}
    color={ICONS[id].color}
    // The logos differ in width. What follows them must line up.
    style={[cardStyles.logo, { width: size * 1.25 }]}
    accessibilityLabel={ICONS[id].label}
  />
);
