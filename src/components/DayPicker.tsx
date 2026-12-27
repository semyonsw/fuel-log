/**
 * Opens Android's calendar on a day, as the entry form's date does (see
 * WhenPicker). Bounds are passed in so the caller decides what may be picked;
 * the result is the start of the chosen day.
 *
 * Days here are the app's days, which start at the day-start time (03:30 by
 * default) and are named after the date they start on. The calendar only
 * knows dates, so it is shown the NAME of the day (`logicalDate`), and the
 * date picked is turned into that day's start: picking the 27th means the
 * 27th 03:30 → 28th 03:30, never "the day containing 27th 00:00" (the 26th).
 */

import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';

import { dayNamed, logicalDate } from '../lib/dayStart';

export function openDayPicker({
  day,
  min,
  max,
  onPick,
}: {
  day: number;
  min?: number;
  max?: number;
  onPick: (day: number) => void;
}) {
  DateTimePickerAndroid.open({
    value: logicalDate(day),
    mode: 'date',
    ...(min !== undefined ? { minimumDate: logicalDate(min) } : {}),
    ...(max !== undefined ? { maximumDate: logicalDate(max) } : {}),
    onChange: (event, date) => {
      if (event.type !== 'set' || !date) return;
      onPick(dayNamed(date));
    },
  });
}
