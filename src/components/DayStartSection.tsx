/**
 * "Day starts at" on Settings: when the app's day begins (lib/dayStart). The
 * default 03:30 keeps a late drive home in the evening it belongs to; 00:00
 * is the plain calendar.
 *
 * A box showing the current time opens the choices INLINE underneath, like
 * the place dropdown (Dropdown.tsx), rather than a modal: Settings is one
 * ScrollView, and thirteen half-hour rows in a capped list are one glance.
 * Picking closes it. App.tsx applies the stored value on every render, so
 * History and Summary regroup at once.
 */

import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { t } from '../i18n';
import { DAY_START_CHOICES, formatDayStart } from '../lib/dayStart';
import { useSettings } from '../state/settings';
import { colors, fonts, radius, spacing, TOUCH, type } from '../theme';
import { ChevronIcon } from './icons';
import { SectionLabel, Tap } from './ui';

/** About five rows; the list scrolls past that. */
const LIST_MAX = TOUCH * 5;

export function DayStartSection() {
  const dayStartMin = useSettings((s) => s.dayStartMin);
  const [open, setOpen] = useState(false);
  const current = formatDayStart(dayStartMin);

  const pick = (min: number) => {
    useSettings.getState().set({ dayStartMin: min });
    setOpen(false);
  };

  return (
    <View style={styles.group}>
      <SectionLabel>{t('app.settings.dayStart')}</SectionLabel>
      <Tap
        onPress={() => setOpen((o) => !o)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={t('app.settings.dayStartA11y', { time: current })}
        style={[styles.box, open && styles.boxOpen]}
      >
        <Text style={styles.value}>{current}</Text>
        <View style={open ? styles.flipped : null}>
          <ChevronIcon down size={18} color={open ? colors.accent : colors.muted} />
        </View>
      </Tap>
      {open ? (
        <View style={styles.panel}>
          <ScrollView style={styles.list} nestedScrollEnabled showsVerticalScrollIndicator>
            {DAY_START_CHOICES.map((min, i) => {
              const on = min === dayStartMin;
              const label = formatDayStart(min);
              return (
                <Tap
                  key={min}
                  onPress={() => pick(min)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={t('app.settings.dayStartOption', { time: label })}
                  style={[styles.row, i > 0 && styles.rowRule, on && styles.rowOn]}
                >
                  <Text style={[styles.rowText, on && styles.rowTextOn]}>{label}</Text>
                </Tap>
              );
            })}
          </ScrollView>
        </View>
      ) : null}
      <Text style={styles.hint}>{t('app.settings.dayStartHint')}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: spacing.sm, marginTop: spacing.sm },
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 56,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.md,
  },
  boxOpen: { borderColor: colors.accent },
  value: {
    color: colors.text,
    fontFamily: fonts.num,
    fontSize: 16,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  flipped: { transform: [{ rotate: '180deg' }] },
  panel: {
    backgroundColor: colors.surface2,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  list: { maxHeight: LIST_MAX },
  row: {
    minHeight: TOUCH,
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  rowRule: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  rowOn: { backgroundColor: colors.accentSoft },
  rowText: { color: colors.text, ...type.body, fontVariant: ['tabular-nums'] },
  rowTextOn: { color: colors.accent, fontWeight: '600' },
  hint: {
    color: colors.muted,
    fontFamily: fonts.ui,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
    marginHorizontal: spacing.xs,
  },
});
