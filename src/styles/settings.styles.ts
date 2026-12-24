import { Platform, StyleSheet } from 'react-native';
import { theme } from './theme';

const { colors, spacing, radius, layout, typography, opacity } = theme;

const PICKER_WIDTH = Platform.select({ android: 144, default: 120 });

export const styles = StyleSheet.create({
  account: {
    color: colors.textPrimary,
    flex: 1,
    fontSize: typography.size.lg,
  },
  action: {
    color: colors.primary,
    fontSize: typography.size.lg,
    fontWeight: typography.weight.medium,
  },
  backButton: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing.xs,
    height: layout.headerHeight,
    paddingHorizontal: spacing.lg,
  },
  backButtonText: {
    color: colors.textSecondary,
    fontSize: typography.size.xl,
  },
  code: {
    color: colors.textPrimary,
    fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }),
    fontSize: typography.size.md,
  },
  connectButton: {
    alignItems: 'center',
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    height: layout.buttonHeight,
    justifyContent: 'center',
  },
  connectButtonText: {
    color: colors.white,
    fontSize: typography.size.lg,
    fontWeight: typography.weight.medium,
  },
  container: {
    backgroundColor: colors.background,
    flex: 1,
  },
  content: {
    flexGrow: 1,
    gap: spacing.xxl,
    paddingHorizontal: spacing.xl,
  },
  disabled: {
    opacity: opacity.high,
  },
  error: {
    color: colors.danger,
    fontSize: typography.size.md,
  },
  footer: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing.xl,
    justifyContent: 'center',
    marginTop: 'auto',
    paddingVertical: spacing.xl,
  },
  form: {
    gap: spacing.lg,
    paddingBottom: spacing.xl,
    paddingTop: spacing.sm,
  },
  header: {
    height: layout.headerHeight,
  },
  input: {
    borderColor: colors.border,
    borderRadius: radius.md,
    borderWidth: 1,
    color: colors.textPrimary,
    fontSize: typography.size.md,
    height: layout.headerHeight,
    paddingHorizontal: spacing.md,
  },
  label: {
    color: colors.textPrimary,
    fontSize: typography.size.md,
    fontWeight: typography.weight.medium,
    marginBottom: spacing.xs,
  },
  link: {
    color: colors.textSecondary,
    fontSize: typography.size.base,
    textDecorationLine: 'underline',
  },
  picker: {
    backgroundColor: colors.transparent,
    color: colors.textPrimary,
    // Android cuts the text of a lower picker.
    height: Platform.select({ android: layout.bigButtonHeight, default: layout.headerHeight }),
    width: PICKER_WIDTH,
  },
  pickerContainer: {
    overflow: 'hidden',
    width: PICKER_WIDTH,
  },
  pickerItem: {
    color: colors.textPrimary,
    fontSize: typography.size.md,
    height: layout.headerHeight,
  },
  row: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing.md,
    justifyContent: 'space-between',
    minHeight: layout.bigButtonHeight,
  },
  setting: {
    color: colors.textPrimary,
    flex: 1,
    fontSize: typography.size.lg,
  },
  switch: {
    alignSelf: 'center',
  },
  text: {
    color: colors.textSecondary,
    fontSize: typography.size.md,
    lineHeight: typography.lineHeight.base,
  },
});
