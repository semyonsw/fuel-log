import { defineStrings } from '../define';

/** Strings for named spots: the trip form's address marker and Settings → Places. Keys are prefixed "places.". */
export const places = defineStrings({
  // Trip form: a From/To filled with the street address the phone looked up.
  'places.addressMarker': 'address',

  // Settings section
  'places.title': 'Places',
  'places.intro':
    'Trips are filled in with the street address. Type your own name for a place on any recorded trip, like "Home", and trips that start or end within 200 m of it get that name.',
  'places.empty': 'No named places yet.',
  'places.rowA11y': '{name}. Tap to rename or delete.',
  'places.name': 'Name',
  'places.save': 'Save',
  'places.cancel': 'Cancel',
  'places.delete': 'Delete place',
  'places.deleteTitle': 'Delete "{name}"?',
  'places.deleteBody':
    'New trips there get the street address again. Trips already logged keep their names.',
});
