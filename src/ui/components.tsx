import React from 'react';
import {
  Pressable,
  PressableProps,
  StyleProp,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  View,
  ViewProps,
  ViewStyle,
} from 'react-native';
import { useTheme } from './theme';
import { RADIUS, SPACING, TOUCH_TARGET_MIN, TYPE_SCALE } from './tokens';

export function ScreenContainer({ style, children, ...rest }: ViewProps) {
  const { colors } = useTheme();
  return (
    <View
      style={[
        {
          flex: 1,
          backgroundColor: colors.background,
          paddingHorizontal: SPACING.screenMargin,
        },
        style,
      ]}
      {...rest}
    >
      {children}
    </View>
  );
}

interface PrimaryButtonProps extends Omit<PressableProps, 'style'> {
  label: string;
  variant?: 'primary' | 'secondary' | 'danger';
  style?: StyleProp<ViewStyle>;
}

export function AppButton({
  label,
  variant = 'primary',
  style,
  disabled,
  ...rest
}: PrimaryButtonProps) {
  const { colors } = useTheme();

  const bg =
    variant === 'primary'
      ? colors.primary
      : variant === 'danger'
        ? colors.danger
        : colors.surface;
  const textColor = variant === 'secondary' ? colors.text : '#FFFFFF';
  const borderColor = variant === 'secondary' ? colors.border : bg;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor: bg,
          borderColor,
          opacity: disabled ? 0.5 : pressed ? 0.85 : 1,
        },
        style,
      ]}
      {...rest}
    >
      <Text style={[TYPE_SCALE.bodyBold, { color: textColor }]}>{label}</Text>
    </Pressable>
  );
}

interface TextFieldProps extends TextInputProps {
  label: string;
  error?: string | null;
}

export function TextField({ label, error, style, ...rest }: TextFieldProps) {
  const { colors } = useTheme();
  return (
    <View style={styles.fieldWrapper}>
      <Text style={[TYPE_SCALE.captionBold, { color: colors.muted, marginBottom: SPACING.xs }]}>
        {label}
      </Text>
      <TextInput
        placeholderTextColor={colors.muted}
        style={[
          styles.input,
          TYPE_SCALE.body,
          {
            backgroundColor: colors.surface,
            color: colors.text,
            borderColor: error ? colors.danger : colors.border,
          },
          style,
        ]}
        {...rest}
      />
      {error ? (
        <Text style={[TYPE_SCALE.caption, { color: colors.danger, marginTop: SPACING.xs }]}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}

interface CourseSpineRowProps {
  color: string;
  title: string;
  subtitle?: string | null;
  rightText?: string;
  onPress?: () => void;
  onLongPress?: () => void;
  accessibilityLabel?: string;
}

export function CourseSpineRow({
  color,
  title,
  subtitle,
  rightText,
  onPress,
  onLongPress,
  accessibilityLabel,
}: CourseSpineRowProps) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      onPress={onPress}
      onLongPress={onLongPress}
      style={({ pressed }) => [
        styles.spineRow,
        {
          backgroundColor: colors.surface,
          borderColor: colors.border,
          opacity: pressed ? 0.85 : 1,
        },
      ]}
    >
      <View style={[styles.spine, { backgroundColor: color }]} />
      <View style={styles.spineContent}>
        <Text style={[TYPE_SCALE.bodyBold, { color: colors.text }]} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={[TYPE_SCALE.caption, { color: colors.muted }]} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {rightText ? (
        <Text style={[TYPE_SCALE.captionBold, { color: colors.muted, marginLeft: SPACING.sm }]}>
          {rightText}
        </Text>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: TOUCH_TARGET_MIN,
    borderRadius: RADIUS.thumbnail,
    borderWidth: 1,
    paddingHorizontal: SPACING.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fieldWrapper: {
    marginBottom: SPACING.md,
  },
  input: {
    minHeight: TOUCH_TARGET_MIN,
    borderWidth: 1,
    borderRadius: RADIUS.thumbnail,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
  },
  spineRow: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFF',
    borderRadius: RADIUS.thumbnail,
    borderWidth: 1,
    overflow: 'hidden',
    marginBottom: SPACING.sm,
    paddingRight: SPACING.md,
  },
  spine: {
    width: 6,
    alignSelf: 'stretch',
    marginRight: SPACING.md,
  },
  spineContent: {
    flex: 1,
    paddingVertical: SPACING.sm,
  },
});
