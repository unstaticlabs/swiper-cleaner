import { StyleSheet } from 'react-native';
import { theme } from './theme';

const { spacing, radius, colors, shadow, layout, typography, opacity } = theme;

export const styles = StyleSheet.create({
  busy: {
    opacity: opacity.high,
  },
  button: {
    alignItems: 'center',
    aspectRatio: 1,
    backgroundColor: colors.primary,
    borderRadius: radius.full,
    flex: 1,
    justifyContent: 'center',
    maxWidth: layout.bigButtonHeight,
    minWidth: layout.smallButtonHeight,
    ...shadow.base,
  },
  buttonDisabled: {
    backgroundColor: colors.textTertiary,
    opacity: opacity.high,
  },
  buttons: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing.md,
    justifyContent: 'space-between',
    marginBottom: spacing.sm,
    paddingHorizontal: spacing.xl,
  },
  card: {
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    bottom: 0,
    left: spacing.xl,
    position: 'absolute',
    right: spacing.xl,
    top: 0,
    ...shadow.base,
  },
  cards: {
    flex: 1,
    marginVertical: spacing.lg,
  },
  container: {
    backgroundColor: colors.background,
    flex: 1,
  },
  deck: {
    flex: 1,
  },
  deleteButton: {
    backgroundColor: colors.danger,
    borderRadius: radius.md,
    justifyContent: 'center',
    minHeight: layout.smallButtonHeight,
    paddingHorizontal: spacing.md,
  },
  end: {
    alignItems: 'center',
    flex: 1,
    gap: spacing.xl,
    justifyContent: 'center',
    padding: spacing.xl,
  },
  filledButton: {
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  filledButtonText: {
    color: colors.textWhite,
    fontSize: typography.size.lg,
    fontWeight: typography.weight.medium,
  },
  header: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing.sm,
    height: layout.headerHeight,
    justifyContent: 'flex-end',
    paddingHorizontal: spacing.lg,
  },
  message: {
    color: colors.textPrimary,
    fontSize: typography.size.xxl,
    fontWeight: typography.weight.medium,
    textAlign: 'center',
  },
  notice: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing.md,
    paddingHorizontal: spacing.xl,
  },
  noticeButton: {
    justifyContent: 'center',
    minHeight: layout.headerHeight,
  },
  noticeButtonText: {
    color: colors.primary,
    fontSize: typography.size.base,
    fontWeight: typography.weight.medium,
  },
  noticeText: {
    color: colors.textPrimary,
    flex: 1,
    fontSize: typography.size.base,
  },
  overlayLabel: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    borderRadius: radius.lg,
    justifyContent: 'center',
  },
  overlayText: {
    color: colors.textWhite,
    fontSize: typography.size.hero,
    fontWeight: typography.weight.bold,
  },
  problems: {
    alignItems: 'center',
    gap: spacing.xl,
  },
  settingsButton: {
    alignItems: 'center',
    height: layout.headerHeight,
    justifyContent: 'center',
    width: layout.headerHeight,
  },
});
