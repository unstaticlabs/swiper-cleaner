import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, {
  interpolate,
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import type { Decision } from '../hooks/deckState';
import { styles } from '../styles/app.styles';
import { colors, theme } from '../styles/theme';
import type { Card } from '../types/post';
import { PostCard } from './PostCard';

const { windowWidth, windowHeight } = theme.layout;

/** How far a card is dragged before letting go decides. */
const REACH_X = windowWidth / 3;
const REACH_Y = windowHeight / 4;

const SPRING = { stiffness: 200, damping: 15, mass: 1, overshootClamping: true };

/** Cards kept on each side of the current one: the last can come back, the next are ready. */
const KEPT = 2;

const WAYS = {
  delete: { x: -1, y: 0, label: 'Delete', color: colors.overlayNope },
  keep: { x: 1, y: 0, label: 'Keep', color: colors.overlayLike },
  repost: { x: 0, y: -1, label: 'Repost', color: colors.primary },
  snooze: { x: 0, y: 1, label: 'Snooze', color: colors.warning },
} as const;
const DECISIONS = Object.keys(WAYS) as Decision[];

/** Where a card goes: out of the screen once decided, else in its place. */
const placeOf = (decision?: Decision) => ({
  x: decision ? WAYS[decision].x * windowWidth * 1.5 : 0,
  y: decision ? WAYS[decision].y * windowHeight * 1.5 : 0,
});

/** What the finger is choosing, and how close it is, from 0 to 1. */
const readDrag = (x: number, y: number): { decision: Decision; progress: number } => {
  'worklet';
  const reachedX = Math.abs(x) / REACH_X;
  const reachedY = Math.abs(y) / REACH_Y;
  const decision = reachedX >= reachedY ? (x < 0 ? 'delete' : 'keep') : y < 0 ? 'repost' : 'snooze';
  return { decision, progress: Math.min(Math.max(reachedX, reachedY), 1) };
};

type Position = { x: SharedValue<number>; y: SharedValue<number> };

const DecisionLabel = ({ decision, x, y }: Position & { decision: Decision }) => {
  const style = useAnimatedStyle(() => {
    const drag = readDrag(x.value, y.value);
    return { opacity: drag.decision === decision ? drag.progress : 0 };
  });
  const { label, color } = WAYS[decision];
  return (
    <Animated.View style={[styles.overlayLabel, { backgroundColor: color }, style]}>
      <Text style={styles.overlayText}>{label}</Text>
    </Animated.View>
  );
};

type SwipeCardProps = {
  card: Card;
  isCurrent: boolean;
  decision?: Decision;
  onDecide: (decision: Decision) => void;
};

const SwipeCard = ({ card, isCurrent, decision, onDecide }: SwipeCardProps) => {
  const isWaiting = !isCurrent && !decision;
  const place = placeOf(decision);
  const x = useSharedValue(place.x);
  const y = useSharedValue(place.y);
  const scale = useSharedValue(isWaiting ? 0.95 : 1);

  useEffect(() => {
    x.set(withSpring(place.x, SPRING));
    y.set(withSpring(place.y, SPRING));
  }, [place.x, place.y, x, y]);

  useEffect(() => {
    scale.set(withTiming(isWaiting ? 0.95 : 1));
  }, [isWaiting, scale]);

  const pan = usePanGesture({
    onUpdate: ({ translationX, translationY }) => {
      x.set(translationX);
      y.set(translationY);
    },
    onDeactivate: ({ canceled }) => {
      const drag = readDrag(x.get(), y.get());
      // A button may have decided about this card under the finger.
      if (drag.progress === 1 && !canceled && !decision) {
        scheduleOnRN(onDecide, drag.decision);
      } else {
        x.set(withSpring(place.x, SPRING));
        y.set(withSpring(place.y, SPRING));
      }
    },
  });

  const style = useAnimatedStyle(() => ({
    transform: [
      { translateX: x.value },
      { translateY: y.value },
      { rotate: `${interpolate(x.value, [-windowWidth, windowWidth], [-20, 20], 'clamp')}deg` },
      { scale: scale.value },
    ],
  }));

  return (
    <GestureDetector gesture={pan}>
      <Animated.View
        style={[styles.card, style]}
        pointerEvents={isCurrent ? 'auto' : 'none'}
        accessibilityElementsHidden={!isCurrent}
        importantForAccessibility={isCurrent ? 'auto' : 'no-hide-descendants'}>
        <PostCard copies={card.copies} />
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          {DECISIONS.map(name => (
            <DecisionLabel key={name} decision={name} x={x} y={y} />
          ))}
        </View>
      </Animated.View>
    </GestureDetector>
  );
};

type CardStackProps = {
  cards: Card[];
  /** What was decided for the first cards. The next one is the current card. */
  decisions: Decision[];
  onDecide: (decision: Decision, place: number) => void;
};

export const CardStack = ({ cards, decisions, onDecide }: CardStackProps) => {
  const current = decisions.length;
  const first = Math.max(current - KEPT, 0);
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      {cards
        .slice(first, current + KEPT + 1)
        .map((card, i) => (
          <SwipeCard
            // A snoozed card is there twice, so its place tells them apart.
            key={`${first + i}:${card.id}`}
            card={card}
            isCurrent={first + i === current}
            decision={decisions[first + i]}
            onDecide={decision => onDecide(decision, first + i)}
          />
        ))
        .reverse()}
    </View>
  );
};
