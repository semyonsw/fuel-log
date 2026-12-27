/**
 * The weekly "what does the odometer say now?" card at the top of History.
 *
 * An in-app card rather than a notification: no new permission or library,
 * and History is opened every drive anyway. Whether it shows is
 * `shouldRemindOdometer` (set up, a week since the last reading, not
 * snoozed). "Later" hides it until the next app day starts (03:30 by
 * default), so it comes back tomorrow, not in a minute. Saving a reading
 * makes it disappear by itself: the latest reading is now.
 */

import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { t } from '../i18n';
import { dayStart } from '../lib/dayStart';
import { dayLabel, logicalDayKey } from '../lib/entries';
import { newId } from '../lib/id';
import {
  formatOdometer,
  issueMessage,
  odometerPoints,
  parseOdometerKm,
  shouldRemindOdometer,
  validateReading,
} from '../lib/odometer';
import { useSettings } from '../state/settings';
import { useLog } from '../state/store';
import { colors, fonts, radius, spacing } from '../theme';
import { Button, Field } from './ui';
import { useNow } from './useNow';

export function OdometerReminder(_props: Record<string, never> = {}) {
  const odometer = useLog((s) => s.odometer);
  const saveReading = useLog((s) => s.saveOdometerReading);
  const snoozedUntil = useSettings((s) => s.odoSnoozedUntil);
  const setSettings = useSettings((s) => s.set);
  const now = useNow();
  const [text, setText] = useState('');
  const [error, setError] = useState<string | undefined>();

  if (!shouldRemindOdometer(odometer, snoozedUntil, now)) return null;

  const points = odometerPoints(odometer);
  const last = points[points.length - 1];

  const save = () => {
    const at = Date.now();
    const km = parseOdometerKm(text);
    const issue =
      km === undefined ? ({ code: 'number' } as const) : validateReading(odometer, { at, km }, at);
    if (issue || km === undefined) {
      setError(issueMessage(issue ?? { code: 'number' }, at));
      return;
    }
    saveReading({ id: newId(), at, km });
    setText('');
    setError(undefined);
  };

  const later = () => {
    setSettings({ odoSnoozedUntil: dayStart(Date.now(), 1) });
    setText('');
    setError(undefined);
  };

  return (
    <View style={styles.card}>
      <Text style={styles.title}>{t('odometer.remind.title')}</Text>
      {last ? (
        <Text style={styles.text}>
          {t('odometer.remind.text', {
            km: formatOdometer(last.km),
            day: dayLabel(logicalDayKey(last.at), now),
          })}
        </Text>
      ) : null}
      <Field
        label={t('odometer.readingKm')}
        value={text}
        onChangeText={(v) => {
          setText(v);
          if (error) setError(undefined);
        }}
        placeholder={last ? String(Math.round(last.km)) : ''}
        keyboardType="numeric"
        returnKeyType="done"
        onSubmitEditing={save}
        suffix={t('lib.unit.km')}
        error={error}
        numeric
      />
      <View style={styles.actions}>
        <View style={styles.flex}>
          <Button label={t('odometer.remind.later')} variant="ghost" onPress={later} />
        </View>
        <View style={styles.flex}>
          <Button label={t('odometer.remind.save')} onPress={save} dim={text.trim() === ''} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.accent,
    borderRadius: radius.lg,
    padding: spacing.lg,
    gap: spacing.md,
  },
  title: { color: colors.text, fontFamily: fonts.ui, fontSize: 18, fontWeight: '700' },
  text: { color: colors.muted, fontFamily: fonts.ui, fontSize: 14, lineHeight: 20 },
  actions: { flexDirection: 'row', gap: spacing.md },
  flex: { flex: 1 },
});
