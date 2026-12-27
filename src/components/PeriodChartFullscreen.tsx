/**
 * Every week or every month since the purchase, filling the screen, opened by
 * tapping a "km per week / month" card on the Summary. The card has room for
 * eight weeks; this is where the whole history is read.
 *
 * The bars sit in a horizontal strip that opens scrolled to the newest period
 * (the right end, where the card's bars end) with that period selected; older
 * ones are a swipe left. Each bar is a full-height column at least TOUCH wide,
 * so a thumb can pick a thin week, and the selected one is named above the
 * strip with its km and what they cost at the refuel-based estimate.
 *
 * Bars follow PeriodBars: no bar where no readings reach, a faded bar for a
 * period they only partly cover. The scale is fixed over the whole history
 * rather than the visible part, so scrolling never changes a bar's height.
 * X or Android back closes it, like FullscreenMap.
 */

import { useRef, useState } from 'react';
import { Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { t } from '../i18n';
import { approxCost } from '../lib/costEstimate';
import {
  formatOdometer,
  periodAxisLabel,
  periodTitle,
  periodYearMark,
  type PeriodKm,
} from '../lib/odometer';
import { niceCeil } from '../lib/stats';
import { colors, fonts, radius, spacing, TOUCH } from '../theme';
import { CloseIcon } from './icons';
import { Tap } from './ui';

const CHART_H = 220;
const CHART_TOP = 20;
/** One column per period: the tap target, never under Material's minimum. */
const SLOT = TOUCH;
const BAR_W = 26;

type Unit = 'week' | 'month';

export function PeriodChartFullscreen({
  visible,
  onClose,
  ...rest
}: {
  visible: boolean;
  onClose: () => void;
  unit: Unit;
  /** Oldest first; the last is the current period. */
  periods: PeriodKm[];
  amdPerKm: number | undefined;
  now: number;
}) {
  return (
    <Modal
      visible={visible}
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
      navigationBarTranslucent
    >
      {/* Mounted on every open, so it starts at the newest period again. */}
      {visible ? <Body onClose={onClose} {...rest} /> : null}
    </Modal>
  );
}

function Body({
  onClose,
  unit,
  periods,
  amdPerKm,
  now,
}: {
  onClose: () => void;
  unit: Unit;
  periods: PeriodKm[];
  amdPerKm: number | undefined;
  now: number;
}) {
  const insets = useSafeAreaInsets();
  const scrollRef = useRef<ScrollView>(null);
  const scrolled = useRef(false);
  const newestWithData = (() => {
    for (let i = periods.length - 1; i >= 0; i--) if (periods[i].km !== undefined) return i;
    return periods.length - 1;
  })();
  const [selected, setSelected] = useState(newestWithData);

  const top = niceCeil(Math.max(0, ...periods.map((p) => p.km ?? 0)));
  const span = CHART_H - CHART_TOP;
  const sel = periods[selected];
  const selCost = sel ? approxCost(amdPerKm, sel.km) : undefined;
  const title = unit === 'week' ? t('odometer.stats.allWeeks') : t('odometer.stats.allMonths');

  const barLabel = (p: PeriodKm) => {
    const period = periodTitle(p, unit, now);
    if (p.km === undefined) return t('odometer.stats.barA11yNone', { period });
    const km = formatOdometer(p.km);
    const cost = approxCost(amdPerKm, p.km);
    return t('odometer.stats.barA11y', { period, km: cost ? `${km}, ${cost}` : km });
  };

  return (
    <View
      style={[
        styles.root,
        { paddingTop: insets.top + spacing.md, paddingBottom: insets.bottom + spacing.lg },
      ]}
    >
      <View style={styles.header}>
        <Text style={styles.title} accessibilityRole="header">
          {title}
        </Text>
        <Tap
          onPress={onClose}
          style={styles.close}
          accessibilityRole="button"
          accessibilityLabel={t('odometer.stats.close')}
          hitSlop={8}
        >
          <CloseIcon />
        </Tap>
      </View>

      {sel ? (
        <View style={styles.detail} accessibilityLiveRegion="polite">
          <Text style={styles.detailLabel}>{periodTitle(sel, unit, now)}</Text>
          {sel.km !== undefined ? (
            <>
              <Text style={styles.detailKm}>{formatOdometer(sel.km)}</Text>
              {selCost ? <Text style={styles.detailCost}>{selCost}</Text> : null}
              {!sel.full ? <Text style={styles.muted}>{t('odometer.stats.partial')}</Text> : null}
            </>
          ) : (
            <Text style={styles.muted}>{t('odometer.stats.noData')}</Text>
          )}
        </View>
      ) : null}

      {top === 0 ? (
        <Text style={styles.muted}>{t('odometer.stats.noBars')}</Text>
      ) : (
        <View style={styles.chart}>
          <ScrollView
            ref={scrollRef}
            horizontal
            showsHorizontalScrollIndicator={false}
            onContentSizeChange={() => {
              // Once, when the columns are laid out: open at the newest period.
              if (scrolled.current) return;
              scrolled.current = true;
              scrollRef.current?.scrollToEnd({ animated: false });
            }}
          >
            <View>
              <View style={[styles.gridTop, { top: CHART_TOP }]} />
              <View style={[styles.gridBase, { top: CHART_H }]} />
              <View style={styles.columns}>
                {periods.map((p, i) => {
                  const h = ((p.km ?? 0) / top) * span;
                  const isSel = i === selected;
                  const current = i === periods.length - 1;
                  const year = periodYearMark(periods, i);
                  return (
                    <Tap
                      key={p.start}
                      onPress={() => setSelected(i)}
                      style={[styles.column, isSel && styles.columnSel]}
                      accessibilityRole="button"
                      accessibilityState={{ selected: isSel }}
                      accessibilityLabel={barLabel(p)}
                    >
                      <View style={styles.barArea}>
                        {h > 0 ? (
                          <View
                            style={[
                              styles.bar,
                              {
                                height: h,
                                backgroundColor: isSel ? colors.accent : colors.accentDim,
                                opacity: p.full ? 1 : 0.45,
                              },
                            ]}
                          />
                        ) : null}
                      </View>
                      <Text
                        style={[styles.axis, (isSel || current) && styles.axisNow]}
                        numberOfLines={1}
                      >
                        {periodAxisLabel(p, unit)}
                      </Text>
                      <Text style={styles.year} numberOfLines={1}>
                        {year ?? ' '}
                      </Text>
                    </Tap>
                  );
                })}
              </View>
            </View>
          </ScrollView>
          <Text style={styles.topLabel} pointerEvents="none">
            {formatOdometer(top)}
          </Text>
        </View>
      )}

      <Text style={styles.hint}>{t('odometer.stats.selectHint')}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg, paddingHorizontal: spacing.lg, gap: spacing.lg },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  title: { color: colors.text, fontFamily: fonts.ui, fontSize: 20, fontWeight: '800' },
  close: {
    width: TOUCH,
    height: TOUCH,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  detail: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: spacing.lg,
    gap: spacing.xs,
    minHeight: 120,
  },
  detailLabel: {
    color: colors.muted,
    fontFamily: fonts.ui,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '700',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  detailKm: {
    color: colors.text,
    fontFamily: fonts.num,
    fontSize: 30,
    fontWeight: '800',
    letterSpacing: -0.5,
    fontVariant: ['tabular-nums'],
  },
  detailCost: { color: colors.accent, fontFamily: fonts.num, fontSize: 18, fontWeight: '700' },
  chart: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    paddingVertical: spacing.md,
    overflow: 'hidden',
  },
  gridTop: { position: 'absolute', left: 0, right: 0, height: 1, backgroundColor: colors.faint },
  gridBase: { position: 'absolute', left: 0, right: 0, height: 1, backgroundColor: colors.border },
  columns: { flexDirection: 'row', paddingHorizontal: spacing.sm },
  column: { width: SLOT, alignItems: 'center', borderRadius: radius.sm },
  columnSel: { backgroundColor: colors.accentWash },
  barArea: { height: CHART_H, width: SLOT, justifyContent: 'flex-end', alignItems: 'center' },
  bar: { width: BAR_W, borderTopLeftRadius: 3, borderTopRightRadius: 3 },
  axis: {
    marginTop: spacing.xs,
    color: colors.muted,
    fontFamily: fonts.ui,
    fontSize: 11,
    fontWeight: '600',
  },
  axisNow: { color: colors.text },
  year: { color: colors.muted, fontFamily: fonts.num, fontSize: 10, fontWeight: '600' },
  topLabel: {
    position: 'absolute',
    top: spacing.xs,
    right: spacing.md,
    color: colors.muted,
    fontFamily: fonts.num,
    fontSize: 11,
    fontWeight: '500',
  },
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
});
