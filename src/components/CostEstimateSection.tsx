/**
 * The Summary's cost estimate learned from refuels: what a km of dashboard
 * range costs, from the AMD paid and the range each refuel added, over every
 * usable refuel (lib/costEstimate). It sits beside the fuel calculator rather
 * than replacing it: the calculator prices km from litres and L/100 km, this
 * needs neither, so the two can be compared.
 *
 * Headline figures both ways (AMD per km, km per 1 000 AMD), how many refuels
 * they rest on and when they last changed, each refuel's figure as a trend
 * (so an odd one shows and can be fixed in the log), a two-way converter, and
 * "Ask AI", which opens the chat with these figures (state/chatRequest).
 *
 * It reads the log itself, so Summary only places it. The estimate covers the
 * whole log, not the selected period: a period rarely holds enough refuels.
 */

import { useMemo, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { plural, t, type StringKey } from '../i18n';
import { amdToKm, costEstimate, formatRate, kmToAmd } from '../lib/costEstimate';
import { costEstimatePrompt, COST_CHAT_TITLE } from '../lib/costEstimatePrompt';
import { formatAmd, parseGrouped } from '../lib/numbers';
import { useChatRequest } from '../state/chatRequest';
import { useLog } from '../state/store';
import { colors, fonts, radius, spacing, TOUCH } from '../theme';
import { TrendLine } from './Charts';
import { SparklesIcon } from './icons';
import { Segmented, Tap } from './ui';

type Mode = 'amd' | 'km';

const MODES: { value: Mode; key: StringKey }[] = [
  { value: 'amd', key: 'estimate.modeAmd' },
  { value: 'km', key: 'estimate.modeKm' },
];

/** "Thu, 12 Oct", with the year when it is not this year's. A calendar date, as written on the refuel. */
function dateLabel(at: number): string {
  const d = new Date(at);
  const label = t('lib.date.day', {
    weekday: t(`lib.weekday.${d.getDay()}` as StringKey),
    date: d.getDate(),
    month: t(`lib.month.${d.getMonth()}` as StringKey),
  });
  return d.getFullYear() === new Date().getFullYear() ? label : `${label} ${d.getFullYear()}`;
}

/** "15 000" — the AMD figure without its unit, for a number set large beside a small unit. */
const amdDigits = (n: number) => formatAmd(n).replace(/ AMD$/, '');

export function CostEstimateSection(_props: Record<string, never> = {}) {
  const entries = useLog((s) => s.entries);
  const est = useMemo(() => costEstimate(entries), [entries]);
  const [mode, setMode] = useState<Mode>('amd');
  const [amount, setAmount] = useState('');

  const ask = () => {
    const text = costEstimatePrompt(est);
    if (text) useChatRequest.getState().request({ text, title: COST_CHAT_TITLE });
  };

  return (
    <>
      <Text style={[styles.label, styles.section]}>{t('estimate.title')}</Text>
      {!est.ok ? (
        <View style={styles.card}>
          <Text style={styles.emptyText}>{t('estimate.empty')}</Text>
          <Text style={styles.muted}>{t('estimate.emptyHow')}</Text>
          {est.skipped.total > 0 ? (
            <Text style={styles.muted}>{plural('estimate.skipped', est.skipped.total)}</Text>
          ) : null}
        </View>
      ) : (
        <>
          <View style={styles.card}>
            <View style={styles.headline}>
              <Figure value={formatRate(est.amdPerKm)} caption={t('estimate.perKm')} />
              <View style={styles.vr} />
              <Figure
                value={formatRate(est.kmPer1000Amd)}
                caption={t('estimate.per1000', { amd: formatAmd(1000) })}
              />
            </View>
            <View style={styles.meta}>
              <Text style={styles.muted}>
                {plural('estimate.basedOn', est.refuels, { date: dateLabel(est.updatedAt) })}
              </Text>
              {est.skipped.total > 0 ? (
                <Text style={styles.muted}>{plural('estimate.skipped', est.skipped.total)}</Text>
              ) : null}
            </View>
            <View style={styles.hr} />
            <Converter
              amdPerKm={est.amdPerKm}
              mode={mode}
              onMode={(m) => {
                setMode(m);
                setAmount('');
              }}
              amount={amount}
              onAmount={setAmount}
            />
          </View>
          <TrendLine
            title={t('estimate.trend')}
            values={est.points.map((p) => p.amdPerKm)}
            format={(n) => t('estimate.trendValue', { n: formatRate(n) })}
            empty={t('estimate.trendNotEnough')}
          />
          <Tap
            onPress={ask}
            accessibilityRole="button"
            accessibilityHint={t('estimate.askAiHint')}
            style={styles.ask}
          >
            <SparklesIcon size={18} color={colors.accent} />
            <Text style={styles.askText} numberOfLines={1} adjustsFontSizeToFit>
              {t('estimate.askAi')}
            </Text>
          </Tap>
        </>
      )}
    </>
  );
}

function Figure({ value, caption }: { value: string; caption: string }) {
  return (
    <View style={styles.figure} accessible accessibilityLabel={`≈ ${value} ${caption}`}>
      <Text style={styles.figureValue} numberOfLines={1} adjustsFontSizeToFit>
        <Text style={styles.approx}>≈ </Text>
        {value}
      </Text>
      <Text style={styles.label} numberOfLines={1} adjustsFontSizeToFit>
        {caption}
      </Text>
    </View>
  );
}

function Converter({
  amdPerKm,
  mode,
  onMode,
  amount,
  onAmount,
}: {
  amdPerKm: number;
  mode: Mode;
  onMode: (m: Mode) => void;
  amount: string;
  onAmount: (v: string) => void;
}) {
  // AMD amounts and km are typed as whole numbers, so "5,000" is five thousand.
  const n = parseGrouped(amount);
  const result = mode === 'amd' ? amdToKm(amdPerKm, n) : kmToAmd(amdPerKm, n);
  const label = t(mode === 'amd' ? 'estimate.money' : 'estimate.distance');

  return (
    <>
      <Segmented
        options={MODES.map((m) => ({ value: m.value, label: t(m.key) }))}
        value={mode}
        onChange={onMode}
        dark
      />
      <View style={styles.field}>
        <Text style={styles.label}>{label}</Text>
        <View style={styles.box}>
          <TextInput
            value={amount}
            onChangeText={onAmount}
            placeholder={mode === 'amd' ? '10000' : '100'}
            placeholderTextColor={colors.muted}
            selectionColor={colors.accent}
            cursorColor={colors.accent}
            keyboardType="decimal-pad"
            accessibilityLabel={label}
            style={styles.input}
          />
          <Text style={styles.suffix} numberOfLines={1}>
            {mode === 'amd' ? 'AMD' : t('summary.unit.km')}
          </Text>
        </View>
      </View>
      {result !== undefined ? (
        <View style={styles.resultBlock}>
          <Text numberOfLines={1} adjustsFontSizeToFit>
            <Text style={styles.result}>≈ {mode === 'amd' ? result : amdDigits(result)}</Text>
            <Text style={styles.resultUnit}> {mode === 'amd' ? t('summary.unit.km') : 'AMD'}</Text>
          </Text>
          <Text style={styles.resultDetail}>
            {t('estimate.resultDetail', { rate: formatRate(amdPerKm) })}
          </Text>
        </View>
      ) : (
        <Text style={styles.muted}>
          {t(mode === 'amd' ? 'estimate.enterAmount' : 'estimate.enterDistance')}
        </Text>
      )}
    </>
  );
}

// Matches the Summary's calculator card, so the two read as siblings.
const styles = StyleSheet.create({
  label: {
    color: colors.muted,
    fontFamily: fonts.ui,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '700',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  section: { marginTop: spacing.sm, marginBottom: -spacing.sm },
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: spacing.lg,
    gap: spacing.lg,
  },
  headline: { flexDirection: 'row', alignItems: 'stretch', gap: spacing.md },
  vr: { width: 1, backgroundColor: colors.border },
  figure: { flex: 1, minWidth: 0, gap: spacing.xs },
  figureValue: {
    color: colors.accent,
    fontFamily: fonts.num,
    fontSize: 30,
    lineHeight: 36,
    fontWeight: '800',
    letterSpacing: -0.5,
    fontVariant: ['tabular-nums'],
  },
  approx: { color: colors.muted, fontWeight: '600' },
  meta: { gap: spacing.xs, marginTop: -spacing.sm },
  hr: { height: 1, backgroundColor: colors.border },
  field: { gap: 6, minWidth: 0 },
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 56,
    backgroundColor: colors.bg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.md,
  },
  input: {
    flex: 1,
    minWidth: 0,
    color: colors.text,
    fontFamily: fonts.num,
    fontSize: 24,
    fontWeight: '700',
    paddingVertical: spacing.md,
  },
  suffix: { color: colors.muted, fontFamily: fonts.ui, fontSize: 16, fontWeight: '600' },
  resultBlock: { gap: spacing.xs },
  result: {
    color: colors.accent,
    fontFamily: fonts.num,
    fontSize: 40,
    lineHeight: 44,
    fontWeight: '700',
    letterSpacing: -1,
    fontVariant: ['tabular-nums'],
  },
  resultUnit: { color: colors.muted, fontFamily: fonts.ui, fontSize: 16, fontWeight: '600' },
  resultDetail: {
    color: colors.muted,
    fontFamily: fonts.num,
    fontSize: 14,
    lineHeight: 18,
    fontWeight: '500',
  },
  muted: {
    color: colors.muted,
    fontFamily: fonts.ui,
    fontSize: 14,
    lineHeight: 18,
    fontWeight: '500',
  },
  emptyText: {
    color: colors.text,
    fontFamily: fonts.ui,
    fontSize: 15,
    lineHeight: 21,
    fontWeight: '600',
  },
  ask: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    minHeight: TOUCH,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.accentDim,
    backgroundColor: colors.accentSoft,
  },
  askText: {
    flexShrink: 1,
    color: colors.accent,
    fontFamily: fonts.ui,
    fontSize: 15,
    fontWeight: '700',
  },
});
