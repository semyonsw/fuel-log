import { defineStrings } from '../define';

/**
 * Strings for the Summary's refuel-based cost estimate (components/
 * CostEstimateSection). Keys are prefixed "estimate.". The two headline
 * figures share one row on a 360dp phone, so their captions stay short.
 */
export const estimate = defineStrings({
  'estimate.title': 'Cost estimate · from your refuels',
  'estimate.perKm': 'AMD per km',
  'estimate.per1000': 'km per {amd}',
  'estimate.basedOn.one': 'Based on {n} refuel · updated {date}',
  'estimate.basedOn.other': 'Based on {n} refuels · updated {date}',
  'estimate.skipped.one': '{n} refuel left out: no range jump to measure.',
  'estimate.skipped.other': '{n} refuels left out: no range jump to measure.',
  'estimate.empty':
    'Log a refuel with Range after refueling, after a range reading, to start the estimate.',
  'estimate.emptyHow':
    'Each refuel’s AMD ÷ the range it added gives a cost per km; every refuel you log refines it.',
  // Odometer km priced at the estimate (Summary → Odometer).
  'estimate.approx': '≈ {amd}',
  'estimate.modeAmd': 'AMD → km',
  'estimate.modeKm': 'km → AMD',
  'estimate.money': 'Money',
  'estimate.distance': 'Distance',
  'estimate.enterAmount': 'Enter an amount',
  'estimate.enterDistance': 'Enter a distance',
  'estimate.resultDetail': 'at {rate} AMD per km',
  'estimate.trend': 'AMD per km, each refuel',
  'estimate.trendValue': '{n} AMD/km',
  'estimate.trendNotEnough': 'A trend needs two refuels with a range jump.',
  'estimate.askAi': 'Ask AI about this estimate',
  'estimate.askAiHint': 'Opens the AI chat with these figures',
});
