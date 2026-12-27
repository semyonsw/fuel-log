/**
 * Settings → "Auto-start trips": start recording when the phone connects to
 * the car, so a drive only needs End trip (lib/autoStart, services/carAutoStart).
 *
 * The car is picked from the phone's paired Bluetooth devices: Android Auto
 * over a cable still brings up the car's Bluetooth link, and Bluetooth is what
 * Android lets a closed app hear about. Listing them needs the Nearby devices
 * permission (Android 12+), asked when the switch is turned on, because the
 * receiver needs it too.
 *
 * Below the car, what can still stop a background start, each shown only
 * while it applies: location not "Allow all the time", and battery use not
 * Unrestricted (Samsung especially). Both are fixed in the app's settings,
 * so one button opens them; the checks re-run when the user comes back.
 */

import * as Location from 'expo-location';
import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  AppState,
  Linking,
  PermissionsAndroid,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';

import {
  carAutoStartAvailable,
  getPairedDevices,
  isIgnoringBatteryOptimizations,
  type PairedDevice,
} from '../../modules/car-autostart';
import { t } from '../i18n';
import { sameDevice, sortDevices } from '../lib/autoStart';
import { useSettings } from '../state/settings';
import { colors, fonts, radius, spacing, TOUCH, type } from '../theme';
import { ChevronIcon } from './icons';
import { Button, SectionLabel, Tap } from './ui';

/** About five rows; the list scrolls past that. */
const LIST_MAX = TOUCH * 5;

async function askBluetooth(): Promise<boolean> {
  if (Platform.OS !== 'android' || Number(Platform.Version) < 31) return true;
  const p = PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT;
  if (await PermissionsAndroid.check(p)) return true;
  return (await PermissionsAndroid.request(p)) === PermissionsAndroid.RESULTS.GRANTED;
}

/** Quietly: the fallback prompt is a notification, but refusing it is the user's call. */
async function askNotifications(): Promise<void> {
  if (Platform.OS !== 'android' || Number(Platform.Version) < 33) return;
  await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS).catch(
    () => {},
  );
}

function permissionAlert() {
  Alert.alert(t('autostart.permTitle'), t('autostart.permText'), [
    { text: t('autostart.notNow'), style: 'cancel' },
    { text: t('autostart.openSettings'), onPress: () => Linking.openSettings() },
  ]);
}

export function AutoStartSection() {
  const enabled = useSettings((s) => s.autoStartEnabled);
  const carAddress = useSettings((s) => s.autoStartCarAddress);
  const carName = useSettings((s) => s.autoStartCarName);
  const [devices, setDevices] = useState<PairedDevice[] | null>(null);
  const [picking, setPicking] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [batteryOk, setBatteryOk] = useState(true);
  const [bgLocation, setBgLocation] = useState(true);

  const recheck = useCallback(() => {
    setBatteryOk(isIgnoringBatteryOptimizations());
    Location.getBackgroundPermissionsAsync()
      .then((r) => setBgLocation(r.status === 'granted'))
      .catch(() => {});
  }, []);

  useEffect(() => {
    recheck();
    const sub = AppState.addEventListener('change', (s) => s === 'active' && recheck());
    return () => sub.remove();
  }, [recheck]);

  const openPicker = async () => {
    if (!(await askBluetooth())) {
      permissionAlert();
      return;
    }
    try {
      setDevices(sortDevices(await getPairedDevices()));
      setLoadError(false);
    } catch {
      setDevices([]);
      setLoadError(true);
    }
    setPicking(true);
  };

  const toggle = async (on: boolean) => {
    const set = useSettings.getState().set;
    if (!on) {
      set({ autoStartEnabled: false });
      setPicking(false);
      return;
    }
    if (!(await askBluetooth())) {
      permissionAlert();
      return;
    }
    await askNotifications();
    set({ autoStartEnabled: true });
    recheck();
    if (!carAddress) await openPicker();
  };

  const pick = (d: PairedDevice) => {
    useSettings.getState().set({ autoStartCarAddress: d.address, autoStartCarName: d.name });
    setPicking(false);
  };

  // A build without the native module (dev client) cannot hear the car.
  if (!carAutoStartAvailable) return null;

  const carLabel = carName || carAddress;

  return (
    <View style={styles.group}>
      <SectionLabel>{t('autostart.title')}</SectionLabel>
      <View style={styles.box}>
        <Text style={styles.toggleText}>{t('autostart.toggle')}</Text>
        <Switch
          value={enabled}
          onValueChange={(v) => void toggle(v)}
          accessibilityLabel={t('autostart.toggle')}
          trackColor={{ false: colors.border, true: colors.accentDim }}
          thumbColor={enabled ? colors.accent : colors.muted}
        />
      </View>
      <Text style={styles.hint}>{t('autostart.hint')}</Text>

      {enabled ? (
        <>
          <Tap
            onPress={() => (picking ? setPicking(false) : void openPicker())}
            accessibilityRole="button"
            accessibilityState={{ expanded: picking }}
            accessibilityLabel={
              carLabel ? `${t('autostart.car')}: ${carLabel}` : t('autostart.pickCar')
            }
            style={[styles.box, picking && styles.boxOpen]}
          >
            <View style={styles.carText}>
              <Text style={styles.carCaption}>{t('autostart.car')}</Text>
              <Text style={carLabel ? styles.value : styles.placeholder} numberOfLines={1}>
                {carLabel || t('autostart.pickCar')}
              </Text>
            </View>
            <View style={picking ? styles.flipped : null}>
              <ChevronIcon down size={18} color={picking ? colors.accent : colors.muted} />
            </View>
          </Tap>
          {picking && devices ? (
            <View style={styles.panel}>
              {devices.length === 0 ? (
                <Text style={styles.empty}>
                  {loadError ? t('autostart.loadFailed') : t('autostart.noDevices')}
                </Text>
              ) : (
                <ScrollView style={styles.list} nestedScrollEnabled showsVerticalScrollIndicator>
                  {devices.map((d, i) => {
                    const on = sameDevice(d.address, carAddress);
                    return (
                      <Tap
                        key={d.address}
                        onPress={() => pick(d)}
                        accessibilityRole="button"
                        accessibilityState={{ selected: on }}
                        accessibilityLabel={d.name || d.address}
                        style={[styles.row, i > 0 && styles.rowRule, on && styles.rowOn]}
                      >
                        <Text style={[styles.rowText, on && styles.rowTextOn]} numberOfLines={1}>
                          {d.name || d.address}
                        </Text>
                        {d.name ? <Text style={styles.rowSub}>{d.address}</Text> : null}
                      </Tap>
                    );
                  })}
                </ScrollView>
              )}
            </View>
          ) : null}
          {picking ? <Text style={styles.hint}>{t('autostart.pickHint')}</Text> : null}

          {!bgLocation ? <Text style={styles.warn}>{t('autostart.location')}</Text> : null}
          <Text style={batteryOk ? styles.hint : styles.warn}>
            {batteryOk ? t('autostart.batteryOk') : t('autostart.battery')}
          </Text>
          {!batteryOk || !bgLocation ? (
            <Button
              label={t('autostart.openSettings')}
              variant="ghost"
              onPress={() => void Linking.openSettings()}
            />
          ) : null}
          <Text style={styles.hint}>{t('autostart.fallback')}</Text>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: spacing.sm, marginTop: spacing.sm },
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    minHeight: 56,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.md,
  },
  boxOpen: { borderColor: colors.accent },
  toggleText: { flex: 1, color: colors.text, ...type.body },
  carText: { flex: 1, paddingVertical: spacing.sm },
  carCaption: { color: colors.muted, ...type.small },
  value: { color: colors.text, ...type.bodyStrong },
  placeholder: { color: colors.accent, ...type.bodyStrong },
  flipped: { transform: [{ rotate: '180deg' }] },
  panel: {
    backgroundColor: colors.surface2,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  list: { maxHeight: LIST_MAX },
  row: {
    minHeight: TOUCH,
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  rowRule: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  rowOn: { backgroundColor: colors.accentSoft },
  rowText: { color: colors.text, ...type.body },
  rowTextOn: { color: colors.accent, fontWeight: '600' },
  rowSub: { color: colors.muted, fontFamily: fonts.num, fontSize: 12 },
  empty: { color: colors.muted, ...type.small, padding: spacing.lg, lineHeight: 18 },
  hint: {
    color: colors.muted,
    fontFamily: fonts.ui,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
    marginHorizontal: spacing.xs,
  },
  warn: {
    color: colors.accent,
    fontFamily: fonts.ui,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600',
    marginHorizontal: spacing.xs,
  },
});
