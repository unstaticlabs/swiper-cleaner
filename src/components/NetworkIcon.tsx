import { FontAwesome6 } from '@expo/vector-icons';
import { colors } from '../styles/theme';
import type { NetworkId } from '../services/network';

const ICONS = {
  bluesky: { name: 'bluesky', color: colors.bluesky },
  x: { name: 'x-twitter', color: colors.black },
} as const;

export const NetworkIcon = ({ id, size }: { id: NetworkId; size: number }) => (
  <FontAwesome6 name={ICONS[id].name} size={size} color={ICONS[id].color} />
);
