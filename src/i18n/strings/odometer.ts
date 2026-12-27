import { defineStrings } from '../define';

/** Strings for the odometer feature. Keys are prefixed "odometer.". */
export const odometer = defineStrings({
  // Validation (lib/odometer issueMessage)
  'odometer.error.number': 'Enter the km the odometer shows.',
  'odometer.error.tooBig': 'That is more km than any odometer shows. Check the digits.',
  'odometer.error.future': 'That time is in the future.',
  'odometer.error.beforePurchase': 'That is before the car was bought.',
  'odometer.error.down': "Odometer can't go down: it said {km} on {day}.",
  'odometer.error.purchaseFuture': 'The purchase date is in the future.',
  'odometer.error.purchaseAfterReadings':
    'There are readings before that date. Pick an earlier date or delete them first.',
  'odometer.error.purchaseAbove': "Odometer can't go down: a reading below that is already logged.",

  // Settings section
  'odometer.title': 'Odometer',
  'odometer.intro':
    'Set when you bought the car and what the odometer said that day (0 for a new car). The app then asks for the odometer about once a week and shows how far you drive on the Summary.',
  'odometer.purchaseDate': 'Bought on',
  'odometer.purchaseDateA11y': 'Purchase date: {day}. Tap to change.',
  'odometer.purchaseKm': 'Odometer on that day',
  'odometer.setUp': 'Save',
  'odometer.cancel': 'Cancel',
  'odometer.bought': 'Bought {day} at {km}',
  'odometer.editSetup': 'Edit purchase',
  'odometer.turnOff': 'Turn off odometer',
  'odometer.turnOffTitle': 'Turn off the odometer?',
  'odometer.turnOffBody':
    'The purchase date and all {n} odometer readings are deleted. Your log is not touched.',
  'odometer.turnOffConfirm': 'Turn off',
  'odometer.newReading': 'Add a reading',
  'odometer.editReading': 'Edit reading',
  'odometer.readingKm': 'Odometer now',
  'odometer.saveReading': 'Save reading',
  'odometer.deleteReading': 'Delete',
  'odometer.deleteTitle': 'Delete this reading?',
  'odometer.deleteBody': '{km} on {day}.',
  'odometer.readings': 'Readings',
  'odometer.noReadings': 'No readings yet. Add what the odometer says now.',
  'odometer.readingA11y': '{km} on {day} at {time}. Tap to edit.',
  'odometer.sincePrev': '+{km}',
  'odometer.showAll': 'Show all {n} readings',
  'odometer.showLess': 'Show fewer',

  // History reminder card
  'odometer.remind.title': 'What does the odometer say now?',
  'odometer.remind.text': 'Time to update the odometer. Last: {km}, {day}.',
  'odometer.remind.save': 'Save',
  'odometer.remind.later': 'Later',

  // Summary statistics
  'odometer.stats.title': 'Odometer',
  'odometer.stats.notSetUp':
    'Set the purchase date and odometer in Settings to see how far you have driven since buying the car.',
  'odometer.stats.needReading':
    'Add an odometer reading in Settings (or answer the weekly card on History) to see how far you drive.',
  'odometer.stats.total': 'Since purchase',
  'odometer.stats.totalSub': 'from {from} to {to}',
  'odometer.stats.owned': 'Days owned',
  'odometer.stats.ownedSince': 'since {day}',
  'odometer.stats.perDay': 'Per day',
  'odometer.stats.perWeek': 'Per week',
  'odometer.stats.perMonth': 'Per month',
  'odometer.stats.avgHint': 'Averages run from the purchase to the latest reading ({day}).',
  'odometer.stats.weeks': 'km per week',
  'odometer.stats.months': 'km per month',
  'odometer.stats.barsHint':
    'Split evenly between readings. A light bar is a period the readings only partly cover.',
  'odometer.stats.noBars': 'No readings cover these periods yet.',
  'odometer.stats.projection': 'Projection',
  'odometer.stats.perYear': '≈ {km} a year',
  'odometer.stats.basis': 'At your pace over the last {n} days of readings.',
  'odometer.stats.projectionNeed': 'A projection needs at least a week of odometer readings.',
  'odometer.stats.nowKm': 'Odometer today ≈ {km}',
  'odometer.stats.endOfYear': 'By the end of {year} ≈ {km}',
  'odometer.stats.milestone': '{km} around {day}',
  'odometer.stats.milestonePassed': '{km} probably passed already. Add a new reading.',
  'odometer.stats.milestoneNever': 'No km over this period, so no date for {km}.',
  'odometer.stats.compare': 'Odometer vs dashboard range',
  'odometer.stats.compareHint':
    'Per week: km the odometer moved, and range the dashboard says was used over the same days.',
  'odometer.stats.compareEmpty':
    'Shows once odometer readings span a week with logged dashboard ranges.',
  'odometer.stats.compareOdo': 'Odometer {km}',
  'odometer.stats.compareUsed': 'Range used {km}',
  'odometer.stats.compareRatio': '{pct}% of driven',
  'odometer.stats.comparePartial': 'part of week',
  'odometer.stats.compareTotal': 'Altogether: {used} of range used for {odo} driven ({pct}%).',
  'odometer.stats.weekOf': 'Week of {day}',
  'odometer.stats.costNeed':
    'For a ≈ AMD cost next to these km, log a refuel with its price and Range after refueling.',
  'odometer.stats.costHint': '≈ costs use the Cost estimate above: {rate} AMD per km.',
  'odometer.stats.openWeeks': 'km per week. Opens every week since the purchase.',
  'odometer.stats.openMonths': 'km per month. Opens every month since the purchase.',
  'odometer.stats.showAll': 'Tap for all',
  'odometer.stats.allWeeks': 'Every week',
  'odometer.stats.allMonths': 'Every month',
  'odometer.stats.close': 'Close chart',
  'odometer.stats.noData': 'No readings cover this period.',
  'odometer.stats.partial': 'Readings cover only part of this period.',
  'odometer.stats.barA11y': '{period}: {km}',
  'odometer.stats.barA11yNone': '{period}: no data',
  'odometer.stats.selectHint': 'Swipe sideways for older periods. Tap a bar for its km and cost.',
});
