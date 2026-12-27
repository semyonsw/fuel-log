import { defineStrings } from '../define';

/** Strings for auto-starting a trip when the car connects; keys are prefixed "autostart.". */
export const autostart = defineStrings({
  'autostart.title': 'Auto-start trips',
  'autostart.toggle': 'Start recording when the car connects',
  'autostart.hint':
    'When the phone connects to the car (Android Auto or Bluetooth), Fuel Log starts recording the trip by itself. At the end you only press End trip.',
  'autostart.car': 'Car',
  'autostart.pickCar': 'Choose your car',
  'autostart.pickHint': 'Your car as it appears in the phone’s paired Bluetooth devices.',
  'autostart.noDevices':
    'No paired Bluetooth devices. Pair the phone with the car in Android’s Bluetooth settings, then try again.',
  'autostart.loadFailed': 'Could not read the paired devices.',
  'autostart.permTitle': 'Allow Nearby devices',
  'autostart.permText':
    'Fuel Log needs the Nearby devices permission to notice when your car connects. Turn it on in the app’s settings.',
  'autostart.notNow': 'Not now',
  'autostart.openSettings': 'Open app settings',
  'autostart.battery':
    'Android may block a trip from starting in the background. In the app’s settings set Battery to Unrestricted.',
  'autostart.batteryOk': 'Battery use is Unrestricted.',
  'autostart.location':
    'Location is not set to “Allow all the time”, so a trip cannot start by itself.',
  'autostart.fallback':
    'If Android still blocks it, a notification with Start trip appears instead: one tap starts the trip.',
  'autostart.n.channelRecording': 'Trip recording',
  'autostart.n.channelPrompt': 'Car connected',
  'autostart.n.startingTitle': 'Car connected',
  'autostart.n.startingBody': 'Starting the trip…',
  'autostart.n.recordingTitle': 'Trip recording started',
  'autostart.n.recordingBody': 'Started when the car connected. Open Fuel Log to end the trip.',
  'autostart.n.promptTitle': 'Car connected',
  'autostart.n.promptBody':
    'The trip could not start by itself. Tap Start trip to record this drive.',
  'autostart.n.promptAction': 'Start trip',
});
