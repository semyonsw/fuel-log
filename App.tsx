/**
 * App shell: safe area, system colours, the three tabs, and the overlays (the
 * entry form and the AI chat).
 *
 * No navigation library: there are three tabs, one form and one chat, so plain
 * state is simpler and has no native setup. Overlays render above the tabs
 * (tab bar included) so they behave like full-screen sheets and handle their
 * own Android back. Back on Summary or Settings returns to History before leaving
 * the app, which is what Android users expect from a bottom-tab app.
 *
 * The tab bar is icons only; a long press reveals the names (see
 * `lib/tabLabels`). The root view watches every touch so the next touch
 * outside the bar, a tap or the start of a scroll, hides them again.
 *
 * Until the stores have read AsyncStorage (and a trip left recording by a
 * killed app is restored, and the Gemini key is read from the keystore) we show a bare loading state, so a user with
 * history never sees the "nothing logged yet" screen flash. The first launch
 * shows the welcome/permissions screen once. Auto-backup starts only after
 * everything has loaded, so a half-read store is never written out.
 *
 * `services/tracking` is imported for its side effect: the background GPS
 * task must be defined before anything mounts. `services/carAutoStart` too:
 * it registers the headless task that starts a trip when the car connects.
 * A tap on its "Start trip" notification lands here and runs the same start
 * as the button on History.
 */

import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, BackHandler, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';

import './src/services/tracking';
import { startCarAutoStartSync, watchStartRequests } from './src/services/carAutoStart';
import { LogTabIcon, SettingsTabIcon, SummaryTabIcon } from './src/components/icons';
import { Tap } from './src/components/ui';
import { t, type StringKey } from './src/i18n';
import { emptyDraft, type Draft } from './src/lib/draft';
import { nextLabelsShown, type TabLabelEvent } from './src/lib/tabLabels';
import { startAutoBackup } from './src/services/backup';
import { loadApiKey } from './src/services/secrets';
import { restoreTracking } from './src/services/tracking';
import { ChatScreen } from './src/screens/ChatScreen';
import { EntryForm, type FormMarkers, type PendingAddresses } from './src/screens/EntryForm';
import { LogScreen, startTrip } from './src/screens/LogScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { SummaryScreen } from './src/screens/SummaryScreen';
import { WelcomeScreen } from './src/screens/WelcomeScreen';
import { useChatRequest } from './src/state/chatRequest';
import { useChats } from './src/state/chats';
import { useSettings } from './src/state/settings';
import { setDayStart } from './src/lib/dayStart';
import { useLog } from './src/state/store';
import { colors, fonts, spacing } from './src/theme';
import type { Entry } from './src/types';

type Tab = 'history' | 'summary' | 'settings';
/** null = closed; `editing` = an existing entry; `initial` = a pre-filled new one. */
type FormState = {
  editing?: Entry;
  initial?: Draft;
  markers?: FormMarkers;
  /** Opened by Stop on a GPS recording (the form then leads with Range left). */
  fromGpsStop?: boolean;
  /** Street addresses still being looked up for the ends GPS could not name. */
  addresses?: Promise<PendingAddresses>;
  key: string;
} | null;

export default function App() {
  useEffect(() => {
    // The root view's colour shows behind the keyboard and during transitions.
    SystemUI.setBackgroundColorAsync(colors.bg).catch(() => {});
  }, []);

  return (
    <SafeAreaProvider style={{ backgroundColor: colors.bg }}>
      {/* "light" content: white status-bar icons on the dark background. */}
      <StatusBar style="light" />
      <Shell />
    </SafeAreaProvider>
  );
}

function Shell() {
  const logReady = useLog((s) => s.hydrated);
  const settingsReady = useSettings((s) => s.hydrated);
  const chatsReady = useChats((s) => s.hydrated);
  const onboarded = useSettings((s) => s.onboarded);
  const dayStartMin = useSettings((s) => s.dayStartMin);
  // Set during render, before any screen computes a day boundary. It is only
  // changed on Settings, and the other tabs mount fresh when opened, so they
  // always compute with the current value.
  setDayStart(dayStartMin);
  const [extrasReady, setExtrasReady] = useState(false);
  const [tab, setTab] = useState<Tab>('history');
  const [form, setForm] = useState<FormState>(null);
  const [chatOpen, setChatOpen] = useState(false);
  const [labelsShown, setLabelsShown] = useState(false);
  const barTouch = useRef(false);
  const ready = logReady && settingsReady && chatsReady && extrasReady;

  useEffect(() => {
    Promise.all([loadApiKey(), restoreTracking()]).finally(() => setExtrasReady(true));
  }, []);
  useEffect(() => (ready ? startAutoBackup() : undefined), [ready]);
  useEffect(() => (ready ? startCarAutoStartSync() : undefined), [ready]);
  useEffect(() => {
    if (!ready || !onboarded) return;
    return watchStartRequests(() => {
      setTab('history');
      void startTrip();
    });
  }, [ready, onboarded]);

  const openNew = useCallback(() => setForm({ key: `new-${Date.now()}` }), []);
  const openEdit = useCallback((entry: Entry) => setForm({ editing: entry, key: entry.id }), []);
  const openRefuel = useCallback(
    () => setForm({ initial: emptyDraft('refuel', Date.now()), key: `refuel-${Date.now()}` }),
    [],
  );
  const openRecorded = useCallback(
    (
      draft: Draft,
      m: { from?: boolean; to?: boolean; distance?: boolean },
      addresses: Promise<PendingAddresses>,
    ) => {
      const mark = t('app.fromGps');
      const address = t('places.addressMarker');
      setForm({
        initial: draft,
        markers: {
          ...(m.from ? { from: draft.fromAuto ? address : mark } : {}),
          ...(m.to ? { to: draft.toAuto ? address : mark } : {}),
          ...(m.distance ? { distance: mark } : {}),
        },
        fromGpsStop: true,
        addresses,
        key: `gps-${Date.now()}`,
      });
    },
    [],
  );
  const closeForm = useCallback(() => setForm(null), []);
  const openChat = useCallback(() => setChatOpen(true), []);
  const closeChat = useCallback(() => setChatOpen(false), []);
  // Another screen asked the chat to send something ("Ask AI" on Summary):
  // open it; ChatScreen takes and sends the request. Already open, it just
  // picks the request up.
  const chatRequested = useChatRequest((s) => s.pending !== null);
  useEffect(() => {
    if (chatRequested) setChatOpen(true);
  }, [chatRequested]);
  const labelEvent = useCallback(
    (e: TabLabelEvent) => setLabelsShown((shown) => nextLabelsShown(shown, e)),
    [],
  );
  const markBarTouch = useCallback(() => {
    barTouch.current = true;
  }, []);
  // Touch events bubble child-first, so the bar's handler has already run for
  // a touch that started inside it by the time this one sees it.
  const onRootTouch = useCallback(() => {
    labelEvent(barTouch.current ? 'touchInBar' : 'touchOutside');
    barTouch.current = false;
  }, [labelEvent]);

  useEffect(() => {
    if (form || chatOpen || tab === 'history') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setTab('history');
      return true;
    });
    return () => sub.remove();
  }, [form, chatOpen, tab]);

  if (!ready) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator color={colors.accent} size="large" />
        <Text style={styles.loadingText}>Fuel Log</Text>
      </View>
    );
  }

  if (!onboarded) return <WelcomeScreen />;

  return (
    // onTouchStart only observes: it never claims the responder, so every
    // touch still reaches its target. A touch that began in the tab bar has
    // already marked itself (child handlers run first) and is let through.
    <View style={styles.root} onTouchStart={onRootTouch}>
      <View style={styles.screen}>
        {tab === 'history' ? (
          <LogScreen
            onAdd={openNew}
            onAddRefuel={openRefuel}
            onEdit={openEdit}
            onAi={openChat}
            onTripRecorded={openRecorded}
          />
        ) : tab === 'summary' ? (
          <SummaryScreen onEdit={openEdit} onAddRefuel={openRefuel} />
        ) : (
          <SettingsScreen />
        )}
      </View>
      <TabBar
        tab={tab}
        onChange={setTab}
        labelsShown={labelsShown}
        onLabelEvent={labelEvent}
        onBarTouch={markBarTouch}
      />
      {chatOpen ? <ChatScreen onClose={closeChat} /> : null}
      {form ? (
        <EntryForm
          key={form.key}
          editing={form.editing}
          initial={form.initial}
          initialMarkers={form.markers}
          fromGpsStop={form.fromGpsStop}
          addresses={form.addresses}
          onClose={closeForm}
        />
      ) : null}
    </View>
  );
}

const TABS: { value: Tab; labelKey: StringKey; Icon: typeof LogTabIcon }[] = [
  { value: 'history', labelKey: 'app.tab.history', Icon: LogTabIcon },
  { value: 'summary', labelKey: 'app.tab.summary', Icon: SummaryTabIcon },
  { value: 'settings', labelKey: 'app.tab.settings', Icon: SettingsTabIcon },
];

/** How far the icon sits lowered while the names are hidden, so it looks centred. */
const ICON_DROP = 9;

function TabBar({
  tab,
  onChange,
  labelsShown,
  onLabelEvent,
  onBarTouch,
}: {
  tab: Tab;
  onChange: (t: Tab) => void;
  labelsShown: boolean;
  onLabelEvent: (e: TabLabelEvent) => void;
  onBarTouch: () => void;
}) {
  const insets = useSafeAreaInsets();
  // 0 = icons only, 1 = names showing. Only opacity and translateY move, so the
  // bar never changes height and the animation runs on the native driver.
  const shown = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(shown, {
      toValue: labelsShown ? 1 : 0,
      duration: 200,
      useNativeDriver: true,
    }).start();
  }, [labelsShown, shown]);

  const iconShift = shown.interpolate({ inputRange: [0, 1], outputRange: [ICON_DROP, 0] });
  const labelShift = shown.interpolate({ inputRange: [0, 1], outputRange: [8, 0] });

  return (
    <View
      style={[styles.tabBar, { paddingBottom: insets.bottom }]}
      accessibilityRole="tablist"
      onTouchStart={onBarTouch}
    >
      {TABS.map(({ value, labelKey, Icon }) => {
        const label = t(labelKey);
        const on = value === tab;
        const color = on ? colors.accent : colors.muted;
        return (
          <Tap
            key={value}
            onPress={() => onChange(value)}
            // With onLongPress set, Pressable does not also fire onPress, so a
            // long press only reveals the names and leaves the tab as it is.
            onLongPress={() => onLabelEvent('longPress')}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={label}
            style={styles.tab}
          >
            <Animated.View style={{ transform: [{ translateY: iconShift }] }}>
              <Icon color={color} />
            </Animated.View>
            <Animated.Text
              importantForAccessibility="no"
              style={[
                styles.tabLabel,
                { color, opacity: shown, transform: [{ translateY: labelShift }] },
              ]}
            >
              {label}
            </Animated.Text>
            <View style={[styles.tabIndicator, on && styles.tabIndicatorOn]} />
          </Tap>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  screen: { flex: 1 },
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.lg,
    backgroundColor: colors.bg,
  },
  loadingText: { color: colors.muted, fontFamily: fonts.ui, fontSize: 16, fontWeight: '600' },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  tab: { flex: 1, minHeight: 60, alignItems: 'center', justifyContent: 'center', gap: 2 },
  tabLabel: { fontFamily: fonts.ui, fontSize: 13, fontWeight: '700' },
  tabIndicator: { position: 'absolute', top: -1, height: 3, width: 40, borderRadius: 2 },
  tabIndicatorOn: { backgroundColor: colors.accent },
});
