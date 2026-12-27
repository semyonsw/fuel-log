/**
 * Bars of odometer km per week or per month, drawn like Charts' MonthBars
 * (same card, same amber, same dashed top line) so the Summary reads as one
 * set of charts. Two differences, both because odometer km are interpolated
 * between readings:
 *
 *   - A period no readings cover has NO bar, not a zero-height one, and the
 *     header shows the newest period that has a figure.
 *   - A period the readings only partly cover (the current week, or the
 *     week of the first reading) is drawn faded: its figure is real but
 *     incomplete, and a short bar there is not a quiet week.
 *
 * The card shows the latest few periods; tapping it opens
 * PeriodChartFullscreen with every period since the purchase. The header
 * prices the newest figure at the cost estimate when there is one.
 */

import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Line, Rect } from 'react-native-svg';

import type { PeriodKm } from '../lib/odometer';
import { niceCeil } from '../lib/stats';
import { colors, fonts, radius, spacing } from '../theme';
import { ChevronIcon } from './icons';
import { Tap } from './ui';

const BARS_H = 120;
const BARS_TOP = 18;
const MAX_BAR_W = 28;
const BAR_FILL = 0.56;

export function PeriodBars({
  title,
  periods,
  label,
  format,
  empty,
  cost,
  onPress,
  accessibilityLabel,
}: {
  title: string;
  /** Oldest first; the last is the current period. */
  periods: PeriodKm[];
  label: (p: PeriodKm) => string;
  format: (km: number) => string;
  empty: string;
  /** "≈ 1 500 AMD" for a km figure, or undefined with no cost estimate. */
  cost?: (km: number) => string | undefined;
  /** Opens the full chart; the whole card is the tap target. */
  onPress?: () => void;
  accessibilityLabel?: string;
}) {
  const [w, setW] = useState(0);
  const values = periods.map((p) => p.km ?? 0);
  const top = niceCeil(Math.max(0, ...values));
  const slot = periods.length > 0 ? w / periods.length : 0;
  const barW = Math.min(MAX_BAR_W, slot * BAR_FILL);
  const span = BARS_H - BARS_TOP;
  const latest = [...periods].reverse().find((p) => p.km !== undefined)?.km;
  const anyData = periods.some((p) => p.km !== undefined);

  const latestCost = anyData && latest !== undefined ? cost?.(latest) : undefined;

  const body = (
    <>
      <View style={styles.head}>
        <View style={styles.titleRow}>
          <Text style={styles.title}>{title}</Text>
          {onPress ? <ChevronIcon color={colors.muted} /> : null}
        </View>
        {anyData && latest !== undefined ? (
          <View style={styles.latestBox}>
            <Text style={styles.latest}>{format(latest)}</Text>
            {latestCost ? <Text style={styles.latestCost}>{latestCost}</Text> : null}
          </View>
        ) : null}
      </View>
      {!anyData || top === 0 ? (
        <Text style={styles.muted}>{empty}</Text>
      ) : (
        <>
          <View onLayout={(e) => setW(e.nativeEvent.layout.width)}>
            {w > 0 ? (
              <Svg width={w} height={BARS_H}>
                <Line
                  x1={0}
                  x2={w}
                  y1={BARS_TOP}
                  y2={BARS_TOP}
                  stroke={colors.faint}
                  strokeWidth={1}
                  strokeDasharray="3,3"
                />
                <Line x1={0} x2={w} y1={BARS_H} y2={BARS_H} stroke={colors.border} />
                {periods.map((p, i) => {
                  const h = ((p.km ?? 0) / top) * span;
                  if (!(h > 0)) return null;
                  const current = i === periods.length - 1;
                  return (
                    <Rect
                      key={p.start}
                      x={i * slot + (slot - barW) / 2}
                      y={BARS_H - h}
                      width={barW}
                      height={h}
                      rx={2}
                      fill={current ? colors.accent : colors.accentDim}
                      opacity={p.full ? 1 : 0.45}
                    />
                  );
                })}
              </Svg>
            ) : (
              <View style={{ height: BARS_H }} />
            )}
            <Text style={styles.topLabel}>{format(top)}</Text>
          </View>
          <View style={styles.axis}>
            {periods.map((p, i) => (
              <Text
                key={p.start}
                style={[styles.axisLabel, i === periods.length - 1 && styles.axisNow]}
                numberOfLines={1}
              >
                {label(p)}
              </Text>
            ))}
          </View>
        </>
      )}
    </>
  );

  if (!onPress) return <View style={styles.card}>{body}</View>;
  return (
    <Tap
      onPress={onPress}
      style={styles.card}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
    >
      {body}
    </Tap>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: spacing.lg,
    gap: spacing.md,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    flexWrap: 'wrap',
  },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  title: { color: colors.text, fontFamily: fonts.ui, fontSize: 15, fontWeight: '700' },
  latestBox: { alignItems: 'flex-end' },
  latest: { color: colors.accent, fontFamily: fonts.num, fontSize: 15, fontWeight: '700' },
  latestCost: { color: colors.muted, fontFamily: fonts.num, fontSize: 12, fontWeight: '600' },
  topLabel: {
    position: 'absolute',
    top: 0,
    right: 0,
    color: colors.muted,
    fontFamily: fonts.num,
    fontSize: 11,
    fontWeight: '500',
  },
  axis: { flexDirection: 'row', marginTop: -spacing.xs },
  axisLabel: {
    flex: 1,
    textAlign: 'center',
    color: colors.muted,
    fontFamily: fonts.ui,
    fontSize: 11,
    fontWeight: '600',
  },
  axisNow: { color: colors.text },
  muted: {
    color: colors.muted,
    fontFamily: fonts.ui,
    fontSize: 14,
    lineHeight: 18,
    fontWeight: '500',
  },
});
