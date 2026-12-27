/**
 * Summary → Odometer: how far the car has gone, from the purchase and the
 * weekly readings (Settings → Odometer). Reads the store itself so it can
 * sit anywhere on the Summary.
 *
 *   Since purchase   total km, days owned, average per day / week / month
 *   Bars             km per week (8) and per month (6), split between readings
 *   Projection       km a year at the recent pace, the odometer at year end,
 *                    and roughly when it reaches the next round 10 000
 *   Comparison       per week, odometer km vs the dashboard range the log says
 *                    was used over the same days, and their ratio
 *
 * Tapping a bar card opens PeriodChartFullscreen with every week or month
 * since the purchase. Next to the averages, the total and the bars, "≈ AMD"
 * prices the km at the refuel-based cost estimate (lib/costEstimate); with no
 * usable refuel yet there is no rate, so no money is shown, only a line on
 * how to get one.
 *
 * All numbers come from lib/odometer. With no purchase set, or only the
 * purchase and no reading yet, it says what to do instead of showing zeros.
 * Always the CURRENT periods, whatever day the Summary is showing: these are
 * figures about the car, not about the selected day.
 */

import { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { t, type StringKey } from '../i18n';
import { approxCost, costEstimate, formatRate, rateOf } from '../lib/costEstimate';
import { dayKey, dayLabel, logicalDayKey } from '../lib/entries';
import { formatKm } from '../lib/numbers';
import {
  allPeriodKm,
  comparisonTotals,
  dayMonth,
  formatOdometer,
  periodAxisLabel,
  periodKm,
  projection,
  sincePurchase,
  weeklyComparison,
  type WeekCompare,
} from '../lib/odometer';
import { useLog } from '../state/store';
import { colors, fonts, radius, spacing } from '../theme';
import { splitUnit } from './format';
import { PeriodBars } from './OdometerCharts';
import { PeriodChartFullscreen } from './PeriodChartFullscreen';
import { useNow } from './useNow';

const WEEKS = 8;
const MONTHS = 6;

export function OdometerStats(_props: Record<string, never> = {}) {
  const odometer = useLog((s) => s.odometer);
  const entries = useLog((s) => s.entries);
  const now = useNow();

  const since = useMemo(() => sincePurchase(odometer, now), [odometer, now]);
  const weeks = useMemo(() => periodKm(odometer, 'week', now, WEEKS), [odometer, now]);
  const months = useMemo(() => periodKm(odometer, 'month', now, MONTHS), [odometer, now]);
  const proj = useMemo(() => projection(odometer, now), [odometer, now]);
  const compare = useMemo(
    () => weeklyComparison(odometer, entries, now, WEEKS),
    [odometer, entries, now],
  );
  const rate = useMemo(() => rateOf(costEstimate(entries)), [entries]);
  const [open, setOpen] = useState<'week' | 'month' | undefined>(undefined);
  // Only while the full chart is open: years of weeks are not worth working
  // out on every Summary render.
  const all = useMemo(() => (open ? allPeriodKm(odometer, open, now) : []), [odometer, open, now]);
  const cost = (km: number | undefined) => approxCost(rate, km);

  const heading = <Text style={[styles.label, styles.section]}>{t('odometer.stats.title')}</Text>;

  if (!since) {
    return (
      <>
        {heading}
        <Text style={styles.muted}>{t('odometer.stats.notSetUp')}</Text>
      </>
    );
  }

  if (since.perDay === undefined) {
    return (
      <>
        {heading}
        <Text style={styles.muted}>{t('odometer.stats.needReading')}</Text>
      </>
    );
  }

  const latestDay = dayLabel(logicalDayKey(since.latestAt), now);

  return (
    <>
      {heading}
      <View style={styles.grid}>
        <View style={[styles.tile, styles.tileFull]}>
          <Text style={styles.label}>{t('odometer.stats.total')}</Text>
          <Big value={formatOdometer(since.totalKm)} />
          <Text style={styles.sub}>
            {t('odometer.stats.totalSub', {
              from: formatOdometer(since.purchaseKm),
              to: formatOdometer(since.latestKm),
            })}
          </Text>
          <Cost text={cost(since.totalKm)} />
        </View>
        <View style={styles.tile}>
          <Text style={styles.label}>{t('odometer.stats.owned')}</Text>
          <Text style={[styles.tileNum, styles.tileValue]}>{since.daysOwned}</Text>
          <Text style={styles.sub}>
            {t('odometer.stats.ownedSince', {
              // A calendar date at midnight: its own date, not the app day before it.
              day: dayLabel(dayKey(since.purchasedAt), now),
            })}
          </Text>
        </View>
        <Tile
          label="odometer.stats.perDay"
          value={formatKm(since.perDay)}
          cost={cost(since.perDay)}
        />
        <Tile
          label="odometer.stats.perWeek"
          value={formatOdometer(since.perWeek ?? 0)}
          cost={cost(since.perWeek)}
        />
        <Tile
          label="odometer.stats.perMonth"
          value={formatOdometer(since.perMonth ?? 0)}
          cost={cost(since.perMonth)}
        />
      </View>
      <Text style={styles.hint}>{t('odometer.stats.avgHint', { day: latestDay })}</Text>
      <Text style={styles.hint}>
        {rate !== undefined
          ? t('odometer.stats.costHint', { rate: formatRate(rate) })
          : t('odometer.stats.costNeed')}
      </Text>

      <PeriodBars
        title={t('odometer.stats.weeks')}
        periods={weeks}
        label={(p) => periodAxisLabel(p, 'week')}
        format={formatOdometer}
        empty={t('odometer.stats.noBars')}
        cost={cost}
        onPress={() => setOpen('week')}
        accessibilityLabel={t('odometer.stats.openWeeks')}
      />
      <PeriodBars
        title={t('odometer.stats.months')}
        periods={months}
        label={(p) => periodAxisLabel(p, 'month')}
        format={formatOdometer}
        empty={t('odometer.stats.noBars')}
        cost={cost}
        onPress={() => setOpen('month')}
        accessibilityLabel={t('odometer.stats.openMonths')}
      />
      <Text style={styles.hint}>{t('odometer.stats.barsHint')}</Text>
      <PeriodChartFullscreen
        visible={open !== undefined}
        onClose={() => setOpen(undefined)}
        unit={open ?? 'week'}
        periods={all}
        amdPerKm={rate}
        now={now}
      />

      <Text style={[styles.label, styles.section]}>{t('odometer.stats.projection')}</Text>
      <View style={styles.card}>
        {proj ? (
          <>
            <Text style={styles.cardBig}>
              {t('odometer.stats.perYear', { km: formatOdometer(proj.perYear) })}
            </Text>
            <Text style={styles.hint}>
              {t('odometer.stats.basis', { n: Math.round(proj.basisDays) })}
            </Text>
            <Text style={styles.cardLine}>
              {t('odometer.stats.nowKm', { km: formatOdometer(proj.estimatedNowKm) })}
            </Text>
            <Text style={styles.cardLine}>
              {t('odometer.stats.endOfYear', {
                year: new Date(now).getFullYear(),
                km: formatOdometer(proj.endOfYearKm),
              })}
            </Text>
            <Text style={styles.cardStrong}>{milestoneLine(proj, now)}</Text>
          </>
        ) : (
          <Text style={styles.muted}>{t('odometer.stats.projectionNeed')}</Text>
        )}
      </View>

      <Text style={[styles.label, styles.section]}>{t('odometer.stats.compare')}</Text>
      <Text style={styles.hint}>{t('odometer.stats.compareHint')}</Text>
      <Comparison rows={compare} />
    </>
  );
}

function milestoneLine(p: NonNullable<ReturnType<typeof projection>>, now: number): string {
  const km = formatOdometer(p.nextMilestoneKm);
  if (p.milestoneAt === undefined) return t('odometer.stats.milestoneNever', { km });
  if (p.milestoneAt < now) return t('odometer.stats.milestonePassed', { km });
  return t('odometer.stats.milestone', { km, day: dayLabel(logicalDayKey(p.milestoneAt), now) });
}

function Comparison({ rows }: { rows: WeekCompare[] }) {
  // A week with no dashboard range logged has nothing to compare: "0% of
  // driven" would read as a finding, so such weeks are left out. Newest first.
  const shown = rows.filter((r) => r.rangeUsedKm > 0).reverse();
  if (shown.length === 0)
    return <Text style={styles.muted}>{t('odometer.stats.compareEmpty')}</Text>;
  const total = comparisonTotals(shown);
  return (
    <>
      <View style={styles.list}>
        {shown.map((r, i) => (
          <View key={r.start} style={[styles.row, i > 0 && styles.divider]}>
            <View style={styles.rowTop}>
              <Text style={styles.rowTitle} numberOfLines={1}>
                {t('odometer.stats.weekOf', { day: dayMonth(r.start) })}
              </Text>
              {r.ratio !== undefined ? (
                <Text style={styles.rowPct}>
                  {t('odometer.stats.compareRatio', { pct: Math.round(r.ratio * 100) })}
                </Text>
              ) : null}
            </View>
            <Text style={styles.rowMore}>
              {t('odometer.stats.compareOdo', { km: formatOdometer(r.odoKm) })} ·{' '}
              {t('odometer.stats.compareUsed', { km: formatOdometer(r.rangeUsedKm) })}
              {r.full ? '' : ` · ${t('odometer.stats.comparePartial')}`}
            </Text>
          </View>
        ))}
      </View>
      {total.ratio !== undefined ? (
        <Text style={styles.hint}>
          {t('odometer.stats.compareTotal', {
            used: formatOdometer(total.rangeUsedKm),
            odo: formatOdometer(total.odoKm),
            pct: Math.round(total.ratio * 100),
          })}
        </Text>
      ) : null}
    </>
  );
}

function Big({ value }: { value: string }) {
  const [num, unit] = splitUnit(value);
  return (
    // One line, shrunk to fit like the Summary's own tiles: "1 523 km" at 30 pt
    // in half a 360 dp screen would otherwise wrap its unit under the number.
    <Text style={styles.tileValue} numberOfLines={1} adjustsFontSizeToFit>
      <Text style={styles.tileNum}>{num}</Text>
      <Text style={styles.tileUnit}> {unit}</Text>
    </Text>
  );
}

function Tile({ label, value, cost }: { label: StringKey; value: string; cost?: string }) {
  return (
    <View style={styles.tile}>
      <Text style={styles.label} numberOfLines={1} adjustsFontSizeToFit>
        {t(label)}
      </Text>
      <Big value={value} />
      <Cost text={cost} />
    </View>
  );
}

/** "≈ 1 500 AMD" under a figure; nothing at all without a cost estimate. */
function Cost({ text }: { text: string | undefined }) {
  if (!text) return null;
  return (
    <Text style={styles.cost} numberOfLines={1} adjustsFontSizeToFit>
      {text}
    </Text>
  );
}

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
  muted: {
    color: colors.muted,
    fontFamily: fonts.ui,
    fontSize: 14,
    lineHeight: 18,
    fontWeight: '500',
  },
  hint: {
    color: colors.muted,
    fontFamily: fonts.ui,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  tile: {
    flexBasis: '47%',
    flexGrow: 1,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: spacing.xs,
    minHeight: 92,
  },
  tileFull: { flexBasis: '100%' },
  tileValue: { lineHeight: 36 },
  tileNum: {
    color: colors.text,
    fontFamily: fonts.num,
    fontSize: 30,
    fontWeight: '800',
    letterSpacing: -0.5,
    fontVariant: ['tabular-nums'],
  },
  tileUnit: { color: colors.muted, fontFamily: fonts.ui, fontSize: 15, fontWeight: '600' },
  sub: { color: colors.muted, fontFamily: fonts.num, fontSize: 13, fontWeight: '500' },
  cost: { color: colors.accent, fontFamily: fonts.num, fontSize: 14, fontWeight: '700' },
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  cardBig: { color: colors.text, fontFamily: fonts.num, fontSize: 24, fontWeight: '800' },
  cardLine: { color: colors.text, fontFamily: fonts.num, fontSize: 14, fontWeight: '600' },
  cardStrong: { color: colors.accent, fontFamily: fonts.num, fontSize: 14, fontWeight: '700' },
  list: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    overflow: 'hidden',
    backgroundColor: colors.surface,
  },
  divider: { borderTopWidth: 1, borderTopColor: colors.border },
  row: {
    justifyContent: 'center',
    gap: 2,
    minHeight: 56,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  rowTop: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  rowTitle: {
    color: colors.text,
    fontFamily: fonts.ui,
    fontSize: 15,
    fontWeight: '600',
    flexShrink: 1,
  },
  rowPct: { color: colors.accent, fontFamily: fonts.num, fontSize: 14, fontWeight: '700' },
  rowMore: { color: colors.muted, fontFamily: fonts.num, fontSize: 13, fontWeight: '600' },
});
