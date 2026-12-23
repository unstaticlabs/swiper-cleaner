import { StyleSheet } from 'react-native';
import { theme } from './theme';

const { spacing, radius, colors, layout, typography } = theme;

export const cardStyles = StyleSheet.create({
  authorContainer: {
    alignItems: 'center',
    flexDirection: 'row',
    marginBottom: spacing.md,
  },
  authorInfo: {
    flex: 1,
    marginLeft: spacing.md,
    maxWidth: '70%',
  },
  avatar: {
    borderRadius: radius.full,
    height: layout.avatarSize,
    width: layout.avatarSize,
  },
  cardContent: {
    display: 'flex',
    flex: 1,
    minHeight: 0,
    overflow: 'hidden',
    padding: spacing.lg,
  },
  dateText: {
    color: colors.textTertiary,
    fontSize: typography.size.base,
  },
  displayName: {
    color: colors.textPrimary,
    fontSize: typography.size.lg,
    fontWeight: typography.weight.medium,
  },
  handle: {
    color: colors.textSecondary,
    fontSize: typography.size.base,
  },
  imageContainer: {
    alignItems: 'center',
    borderRadius: radius.lg,
    flexShrink: 1,
    flex: 1,
    justifyContent: 'center',
    marginVertical: spacing.md,
    minHeight: 200,
    overflow: 'hidden',
    position: 'relative',
    width: '100%',
  },
  linkText: {
    color: colors.secondary,
    textDecorationLine: 'none',
  },
  mediaCounter: {
    backgroundColor: colors.overlayDark,
    borderRadius: radius.md,
    bottom: spacing.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    position: 'absolute',
    right: spacing.sm,
  },
  mediaCounterText: {
    color: colors.white,
    fontSize: typography.size.xs,
    fontWeight: typography.weight.medium,
  },
  postFooter: {
    alignItems: 'flex-start',
    borderTopColor: colors.border,
    borderTopWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: spacing.md,
    paddingTop: spacing.md,
  },
  postImage: {
    flex: 1,
    height: '100%',
    minHeight: 150,
    width: '100%',
  },
  postText: {
    color: colors.textPrimary,
    fontSize: typography.size.lg,
    lineHeight: typography.lineHeight.base,
    marginBottom: spacing.md,
  },
  quoteAuthorAvatar: {
    borderRadius: radius.sm,
    height: layout.smallAvatarSize,
    width: layout.smallAvatarSize,
  },
  quoteAuthorContainer: {
    alignItems: 'center',
    flexDirection: 'row',
    marginBottom: spacing.sm,
  },
  quoteAuthorInfo: {
    flex: 1,
    marginLeft: spacing.sm,
    maxWidth: '70%',
  },
  quoteContainer: {
    borderColor: colors.border,
    borderRadius: radius.md,
    borderWidth: 1,
    display: 'flex',
    flex: 1,
    marginVertical: spacing.md,
    minHeight: 0,
    overflow: 'hidden',
    padding: spacing.md,
  },
  quoteDisplayName: {
    color: colors.textPrimary,
    fontSize: typography.size.base,
    fontWeight: typography.weight.medium,
  },
  quoteHandle: {
    color: colors.textSecondary,
    fontSize: typography.size.xs,
  },
  quoteText: {
    color: colors.textPrimary,
    fontSize: typography.size.base,
    lineHeight: typography.lineHeight.tight,
  },
  renderCardContainer: {
    backgroundColor: colors.white,
    borderRadius: radius.xl,
    display: 'flex',
    flex: 1,
    overflow: 'hidden',
    width: '100%',
  },
  repostIndicator: {
    color: colors.textTertiary,
    fontSize: typography.size.sm,
    position: 'absolute',
    right: spacing.lg,
    top: spacing.lg,
  },
  scrollableContent: {
    display: 'flex',
    flex: 1,
    minHeight: 0,
    overflow: 'hidden',
  },
  statText: {
    color: colors.textSecondary,
    fontSize: typography.size.base,
  },
  statsContainer: {
    alignItems: 'flex-end',
    flexDirection: 'row',
    gap: spacing.xs,
  },
});
