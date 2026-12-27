/**
 * Settings → Places: the user's named spots, to rename or delete.
 *
 * Spots are made on the trip form (typing a name on a recorded trip), not
 * here: a spot needs coordinates, and the trip is where they come from. So
 * this is only a list; tapping a row opens it in place with its name to edit,
 * Save and Delete. A rename also renames the trips there that still showed
 * the address or the old name (lib/spots `renameSpot`).
 */

import { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { t } from '../i18n';
import { renameSpot } from '../lib/spots';
import { useLog } from '../state/store';
import { colors, fonts, radius, spacing, TOUCH } from '../theme';
import type { NamedSpot } from '../types';
import { ChevronIcon } from './icons';
import { Button, ConfirmSheet, Field, SectionLabel, Tap } from './ui';

export function PlacesSection() {
  const spots = useLog((s) => s.spots);
  const [editing, setEditing] = useState<NamedSpot | undefined>();
  const [name, setName] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const sorted = useMemo(() => [...spots].sort((a, b) => a.name.localeCompare(b.name)), [spots]);

  const open = (s: NamedSpot) => {
    setEditing(s);
    setName(s.name);
  };
  const close = () => setEditing(undefined);

  const save = () => {
    if (!editing) return;
    const log = useLog.getState();
    const learned = renameSpot(log.entries, log.spots, editing.id, name);
    if (learned) log.applyLearned(learned);
    close();
  };

  return (
    <View style={styles.group}>
      <SectionLabel>{t('places.title')}</SectionLabel>
      <Text style={styles.hint}>{t('places.intro')}</Text>
      {sorted.length === 0 ? (
        <Text style={styles.hint}>{t('places.empty')}</Text>
      ) : (
        <View style={styles.list}>
          {sorted.map((s, i) =>
            editing?.id === s.id ? (
              <View key={s.id} style={[styles.edit, i > 0 && styles.divider]}>
                <Field
                  label={t('places.name')}
                  value={name}
                  onChangeText={setName}
                  autoFocus
                  returnKeyType="done"
                  onSubmitEditing={save}
                />
                <View style={styles.actions}>
                  <View style={styles.flex}>
                    <Button label={t('places.cancel')} variant="ghost" onPress={close} />
                  </View>
                  <View style={styles.flex}>
                    <Button label={t('places.save')} onPress={save} dim={name.trim() === ''} />
                  </View>
                </View>
                <Button
                  label={t('places.delete')}
                  variant="danger"
                  onPress={() => setConfirmDelete(true)}
                />
              </View>
            ) : (
              <Tap
                key={s.id}
                onPress={() => open(s)}
                accessibilityRole="button"
                accessibilityLabel={t('places.rowA11y', { name: s.name })}
                style={[styles.row, i > 0 && styles.divider]}
              >
                <Text style={styles.rowName} numberOfLines={1}>
                  {s.name}
                </Text>
                <ChevronIcon />
              </Tap>
            ),
          )}
        </View>
      )}
      <ConfirmSheet
        visible={confirmDelete && editing !== undefined}
        title={t('places.deleteTitle', { name: editing?.name ?? '' })}
        body={t('places.deleteBody')}
        confirmLabel={t('places.delete')}
        danger
        onConfirm={() => {
          if (editing) useLog.getState().removeSpot(editing.id);
          setConfirmDelete(false);
          close();
        }}
        onCancel={() => setConfirmDelete(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: spacing.sm, marginTop: spacing.sm },
  hint: {
    color: colors.muted,
    fontFamily: fonts.ui,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
    marginHorizontal: spacing.xs,
  },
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
    minHeight: TOUCH + 4,
    paddingHorizontal: spacing.lg,
  },
  rowName: { flex: 1, color: colors.text, fontFamily: fonts.ui, fontSize: 16, fontWeight: '600' },
  edit: { padding: spacing.lg, gap: spacing.lg },
  actions: { flexDirection: 'row', gap: spacing.md },
  flex: { flex: 1 },
});
