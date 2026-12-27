/**
 * Settings → Odometer: the purchase (date + km that day) and the readings.
 *
 * Off until a purchase is saved: nothing on History or the Summary asks for
 * the odometer before the user chose to track it. Once set up the section is
 * a reading form (km + when, defaulting to now) over the list of readings,
 * newest first; tapping a reading loads it into the same form to correct or
 * delete it, so there is one form to learn, not two. Every save goes through
 * lib/odometer's validation: the odometer only goes up, nothing before the
 * purchase, nothing in the future.
 *
 * The purchase is a calendar date (stored as local midnight), picked with
 * Android's calendar; the future is not offered.
 */

import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { t } from '../i18n';
import { dayKey, dayLabel, formatTime, logicalDayKey } from '../lib/entries';
import { newId } from '../lib/id';
import {
  formatOdometer,
  issueMessage,
  parseOdometerKm,
  purchaseDay,
  readingsNewestFirst,
  validateReading,
  validateSetup,
} from '../lib/odometer';
import { useLog } from '../state/store';
import { colors, fonts, radius, spacing, TOUCH } from '../theme';
import type { OdometerReading } from '../types';
import { ChevronIcon } from './icons';
import { Button, ConfirmSheet, Field, SectionLabel, Tap } from './ui';
import { WhenPicker } from './WhenPicker';

/** The list stays short on Settings; a year of weekly readings is behind "Show all". */
const LIST_SHORT = 8;

export function OdometerSection(_props: Record<string, never> = {}) {
  const odometer = useLog((s) => s.odometer);
  const [editingSetup, setEditingSetup] = useState(false);
  const [confirmOff, setConfirmOff] = useState(false);
  const setup = odometer.setup;

  return (
    <View style={styles.group}>
      <SectionLabel>{t('odometer.title')}</SectionLabel>
      {!setup || editingSetup ? (
        <SetupForm
          key={setup ? 'edit' : 'new'}
          onDone={() => setEditingSetup(false)}
          onCancel={setup ? () => setEditingSetup(false) : undefined}
        />
      ) : (
        <View style={styles.card}>
          <Text style={styles.bought}>
            {t('odometer.bought', {
              day: dayLabel(dayKey(setup.purchasedAt), Date.now()),
              km: formatOdometer(setup.purchaseKm),
            })}
          </Text>
          <View style={styles.links}>
            <Tap
              onPress={() => setEditingSetup(true)}
              accessibilityRole="button"
              style={styles.link}
            >
              <Text style={styles.linkText}>{t('odometer.editSetup')}</Text>
            </Tap>
            <Tap onPress={() => setConfirmOff(true)} accessibilityRole="button" style={styles.link}>
              <Text style={[styles.linkText, styles.linkDanger]}>{t('odometer.turnOff')}</Text>
            </Tap>
          </View>
        </View>
      )}
      {setup ? <Readings /> : null}
      <ConfirmSheet
        visible={confirmOff}
        title={t('odometer.turnOffTitle')}
        body={t('odometer.turnOffBody', { n: odometer.readings.length })}
        confirmLabel={t('odometer.turnOffConfirm')}
        danger
        onConfirm={() => {
          useLog.getState().setOdometerSetup(undefined);
          setConfirmOff(false);
        }}
        onCancel={() => setConfirmOff(false)}
      />
    </View>
  );
}

function SetupForm({ onDone, onCancel }: { onDone: () => void; onCancel?: () => void }) {
  const odometer = useLog((s) => s.odometer);
  const setSetup = useLog((s) => s.setOdometerSetup);
  const [purchasedAt, setPurchasedAt] = useState(
    () => odometer.setup?.purchasedAt ?? purchaseDay(Date.now()),
  );
  const [kmText, setKmText] = useState(() =>
    odometer.setup ? String(odometer.setup.purchaseKm) : '',
  );
  const [error, setError] = useState<string | undefined>();
  const dayText = dayLabel(dayKey(purchasedAt), Date.now());

  const pickDate = () =>
    DateTimePickerAndroid.open({
      value: new Date(purchasedAt),
      mode: 'date',
      maximumDate: new Date(),
      onChange: (event, date) => {
        if (event.type !== 'set' || !date) return;
        setPurchasedAt(purchaseDay(date.getTime()));
        setError(undefined);
      },
    });

  const save = () => {
    const now = Date.now();
    const km = parseOdometerKm(kmText);
    const next = { purchasedAt, purchaseKm: km ?? NaN };
    const issue = validateSetup(next, odometer.readings, now);
    if (issue) {
      setError(issueMessage(issue, now));
      return;
    }
    setSetup(next);
    onDone();
  };

  return (
    <View style={styles.card}>
      {odometer.setup ? null : <Text style={styles.hint}>{t('odometer.intro')}</Text>}
      <View style={styles.field}>
        <SectionLabel>{t('odometer.purchaseDate')}</SectionLabel>
        <Tap
          onPress={pickDate}
          accessibilityRole="button"
          accessibilityLabel={t('odometer.purchaseDateA11y', { day: dayText })}
          style={styles.dateRow}
        >
          <Text style={styles.dateText}>{dayText}</Text>
          <ChevronIcon down color={colors.muted} />
        </Tap>
      </View>
      <Field
        label={t('odometer.purchaseKm')}
        value={kmText}
        onChangeText={(v) => {
          setKmText(v);
          setError(undefined);
        }}
        placeholder="0"
        keyboardType="numeric"
        returnKeyType="done"
        onSubmitEditing={save}
        suffix={t('lib.unit.km')}
        error={error}
        numeric
      />
      <View style={styles.actions}>
        {onCancel ? (
          <View style={styles.flex}>
            <Button label={t('odometer.cancel')} variant="ghost" onPress={onCancel} />
          </View>
        ) : null}
        <View style={styles.flex}>
          <Button label={t('odometer.setUp')} onPress={save} dim={kmText.trim() === ''} />
        </View>
      </View>
    </View>
  );
}

function Readings() {
  const odometer = useLog((s) => s.odometer);
  const saveReading = useLog((s) => s.saveOdometerReading);
  const removeReading = useLog((s) => s.removeOdometerReading);
  const [editing, setEditing] = useState<OdometerReading | undefined>();
  const [kmText, setKmText] = useState('');
  // Undefined = "now at the moment of saving", so a form left open still saves the right time.
  const [at, setAt] = useState<number | undefined>();
  const [error, setError] = useState<string | undefined>();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [showAll, setShowAll] = useState(false);

  const sorted = useMemo(() => readingsNewestFirst(odometer.readings), [odometer.readings]);
  const shown = showAll ? sorted : sorted.slice(0, LIST_SHORT);
  const purchaseKm = odometer.setup?.purchaseKm ?? 0;

  const reset = () => {
    setEditing(undefined);
    setKmText('');
    setAt(undefined);
    setError(undefined);
  };

  const startEdit = (r: OdometerReading) => {
    setEditing(r);
    setKmText(String(r.km));
    setAt(r.at);
    setError(undefined);
  };

  const save = () => {
    const now = Date.now();
    const when = at ?? now;
    const km = parseOdometerKm(kmText);
    const issue =
      km === undefined
        ? ({ code: 'number' } as const)
        : validateReading(odometer, { id: editing?.id, at: when, km }, now);
    if (issue || km === undefined) {
      setError(issueMessage(issue ?? { code: 'number' }, now));
      return;
    }
    saveReading({ id: editing?.id ?? newId(), at: when, km });
    reset();
  };

  return (
    <>
      <View style={styles.card}>
        <Text style={styles.formTitle}>
          {t(editing ? 'odometer.editReading' : 'odometer.newReading')}
        </Text>
        <Field
          label={t('odometer.readingKm')}
          value={kmText}
          onChangeText={(v) => {
            setKmText(v);
            setError(undefined);
          }}
          keyboardType="numeric"
          returnKeyType="done"
          onSubmitEditing={save}
          suffix={t('lib.unit.km')}
          error={error}
          numeric
        />
        <WhenPicker
          at={at ?? Date.now()}
          onChange={(v) => {
            setAt(v);
            setError(undefined);
          }}
        />
        <View style={styles.actions}>
          {editing ? (
            <View style={styles.flex}>
              <Button label={t('odometer.cancel')} variant="ghost" onPress={reset} />
            </View>
          ) : null}
          <View style={styles.flex}>
            <Button label={t('odometer.saveReading')} onPress={save} dim={kmText.trim() === ''} />
          </View>
        </View>
        {editing ? (
          <Button
            label={t('odometer.deleteReading')}
            variant="danger"
            onPress={() => setConfirmDelete(true)}
          />
        ) : null}
      </View>

      <SectionLabel>{t('odometer.readings')}</SectionLabel>
      {sorted.length === 0 ? (
        <Text style={styles.hint}>{t('odometer.noReadings')}</Text>
      ) : (
        <View style={styles.list}>
          {shown.map((r, i) => {
            // The next-older reading (or the purchase) is what this one added to.
            const prev = sorted[i + 1]?.km ?? purchaseKm;
            const added = r.km - prev;
            const day = dayLabel(logicalDayKey(r.at), Date.now());
            const time = formatTime(r.at);
            return (
              <Tap
                key={r.id}
                onPress={() => startEdit(r)}
                accessibilityRole="button"
                accessibilityLabel={t('odometer.readingA11y', {
                  km: formatOdometer(r.km),
                  day,
                  time,
                })}
                style={[
                  styles.row,
                  i > 0 && styles.divider,
                  editing?.id === r.id && styles.rowEditing,
                ]}
              >
                <View style={styles.rowBody}>
                  <Text style={styles.rowWhen}>
                    {day} · {time}
                  </Text>
                  <Text style={styles.rowKm}>{formatOdometer(r.km)}</Text>
                </View>
                {added > 0 ? (
                  <Text style={styles.rowAdded}>
                    {t('odometer.sincePrev', { km: formatOdometer(added) })}
                  </Text>
                ) : null}
                <ChevronIcon />
              </Tap>
            );
          })}
        </View>
      )}
      {sorted.length > LIST_SHORT ? (
        <Tap onPress={() => setShowAll((v) => !v)} accessibilityRole="button" style={styles.link}>
          <Text style={styles.linkText}>
            {showAll ? t('odometer.showLess') : t('odometer.showAll', { n: sorted.length })}
          </Text>
        </Tap>
      ) : null}

      <ConfirmSheet
        visible={confirmDelete && editing !== undefined}
        title={t('odometer.deleteTitle')}
        body={
          editing
            ? t('odometer.deleteBody', {
                km: formatOdometer(editing.km),
                day: dayLabel(logicalDayKey(editing.at), Date.now()),
              })
            : undefined
        }
        confirmLabel={t('odometer.deleteReading')}
        danger
        onConfirm={() => {
          if (editing) removeReading(editing.id);
          setConfirmDelete(false);
          reset();
        }}
        onCancel={() => setConfirmDelete(false)}
      />
    </>
  );
}

const styles = StyleSheet.create({
  group: { gap: spacing.sm, marginTop: spacing.sm },
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: spacing.lg,
    gap: spacing.lg,
  },
  hint: {
    color: colors.muted,
    fontFamily: fonts.ui,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
  },
  field: { gap: spacing.xs + 2 },
  dateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 56,
    backgroundColor: colors.bg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.lg,
  },
  dateText: { flex: 1, color: colors.text, fontFamily: fonts.ui, fontSize: 18, fontWeight: '600' },
  bought: {
    color: colors.text,
    fontFamily: fonts.ui,
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '600',
  },
  formTitle: { color: colors.text, fontFamily: fonts.ui, fontSize: 16, fontWeight: '700' },
  links: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xl, marginTop: -spacing.sm },
  link: { minHeight: TOUCH, justifyContent: 'center' },
  linkText: { color: colors.accent, fontFamily: fonts.ui, fontSize: 15, fontWeight: '700' },
  linkDanger: { color: colors.danger },
  actions: { flexDirection: 'row', gap: spacing.md },
  flex: { flex: 1 },
  list: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    overflow: 'hidden',
    backgroundColor: colors.surface,
  },
  divider: { borderTopWidth: 1, borderTopColor: colors.border },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 60,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  rowEditing: { backgroundColor: colors.accentWash },
  rowBody: { flex: 1, gap: 2 },
  rowWhen: { color: colors.muted, fontFamily: fonts.ui, fontSize: 13, fontWeight: '600' },
  rowKm: { color: colors.text, fontFamily: fonts.num, fontSize: 16, fontWeight: '600' },
  rowAdded: { color: colors.accent, fontFamily: fonts.num, fontSize: 14, fontWeight: '700' },
});
