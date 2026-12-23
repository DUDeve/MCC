// Version history shown in the app ("What's new"). Newest first.
// For every published change: add an entry here (or extend the newest one).
// The deploy workflow reads the first version number for version.json.
export const CHANGES = [
  {
    version: '0.10.1',
    date: '2026-12-23',
    title: 'Performance: tidier sheet',
    items: [
      'The note below the data sheet is gone.',
    ],
  },
  {
    version: '0.10.0',
    date: '2026-12-23',
    title: 'Performance: Calculate',
    items: [
      'Runway, wind, OAT, weight and anti-ice are now in one row on top. "Calculate" enters the speeds and the distance from the QRH tables into the data sheet.',
      'If an input changes afterwards, the old speeds turn grey until you calculate again.',
      '"Tables" opens all QRH tables in a window. The cell for your values is marked; every other table can be looked up freely.',
    ],
  },
  {
    version: '0.9.7',
    date: '2026-12-20',
    title: 'Install as an app',
    items: [
      'When MCC is opened in the browser, the sign-in page and the app show how to add it to the home screen (iPad and iPhone: Share → Add to Home Screen).',
      'On Android, and in Chrome or Edge on a laptop, an "Install app" button installs it directly.',
      'The hint in the app can be hidden; it never shows in the installed app.',
    ],
  },
  {
    version: '0.9.6',
    date: '2026-12-20',
    title: 'Smooth trackpad zoom',
    items: [
      'Pinch to zoom on a laptop trackpad is smooth now (also in Safari on the Mac).',
    ],
  },
  {
    version: '0.9.5',
    date: '2026-12-20',
    title: 'Charts stay on screen',
    items: [
      'A chart can no longer be pushed out of view: its edges stop at the edge of the screen, and a chart smaller than the view stays centred.',
      'The chart name in the chart choice is no longer squeezed; "Manage" and "saved on device" are now small symbols.',
    ],
  },
  {
    version: '0.9.4',
    date: '2026-12-20',
    title: 'Update notice',
    items: [
      'The update notice says "available" instead of "ready".',
    ],
  },
  {
    version: '0.9.3',
    date: '2026-12-20',
    title: 'Update notice',
    items: [
      'The button in the update notice is called "Reload now".',
    ],
  },
  {
    version: '0.9.2',
    date: '2026-12-20',
    title: 'What\'s new for instructors',
    items: [
      'The version history is shown to instructors and admins; students see the version number only.',
    ],
  },
  {
    version: '0.9.1',
    date: '2026-12-20',
    title: 'Faster update notice',
    items: [
      'While the app stays open, it looks for a new version every 2 minutes.',
    ],
  },
  {
    version: '0.9.0',
    date: '2026-12-20',
    title: 'Version history',
    items: [
      'Version number and version history in the menu.',
      'The update notice shows the new version number.',
      'New versions are found more reliably when you come back to the app.',
    ],
  },
  {
    version: '0.8.1',
    date: '2026-12-20',
    title: 'Offline notice and updates',
    items: [
      'The offline notice sits in the menu (phone: top bar) and no longer moves the page.',
      'More space below the iPad status bar.',
      'Fixed: the update notice did not appear when a new version was found at start.',
      'Account page without role; role removed from the menu.',
    ],
  },
  {
    version: '0.8.0',
    date: '2026-12-20',
    title: 'Offline mode',
    items: [
      'The app starts and works without network after one visit online.',
      'Content, charts and your profile are kept on the device.',
      'Data sheets and chart markings made offline are sent when you are back online.',
      'Notice when a new version is ready.',
    ],
  },
  {
    version: '0.7.1',
    date: '2026-12-20',
    title: 'Memory items and performance',
    items: [
      'Memory items (thick frame in the QRH) are marked with a red M per step.',
      'Performance tables use the values of your data sheet.',
      'Head-, tail- and crosswind are worked out from wind and runway.',
      'The table explains which weight, row and column it uses.',
    ],
  },
  {
    version: '0.7.0',
    date: '2026-12-20',
    title: 'New menu',
    items: [
      'Menu in two levels: the lesson with Briefing, Performance and Charts, then the general pages.',
      'Charts are kept on the device after the first view.',
      '"Reset all" in the normal checklists.',
      'No zooming of the whole app by double tap.',
    ],
  },
  {
    version: '0.6.0',
    date: '2026-12-20',
    title: 'Charts',
    items: [
      'Charts per lesson: move, zoom and rotate.',
      'Personal markings: pen, highlighter, line, text, eraser, undo and redo.',
      'With Apple Pencil the pencil draws and fingers only move the chart.',
      'Instructors upload PNG, JPEG or PDF and can crop and rotate.',
    ],
  },
  {
    version: '0.5.0',
    date: '2026-12-20',
    title: 'Performance tables',
    items: [
      'All take-off (anti-ice off and on) and landing tables from the QRH.',
      'Conservative reading without interpolation.',
      'Instructors can correct table values.',
    ],
  },
  {
    version: '0.4.0',
    date: '2026-12-20',
    title: 'Procedures and limitations in tabs',
    items: [
      'Procedures split into 14 tabs, limitations into 4 tabs.',
      'Lesson titles in the lesson choice.',
    ],
  },
  {
    version: '0.3.0',
    date: '2026-12-20',
    title: 'Take-off data sheet',
    items: [
      'Your own take-off and landing data sheet per lesson, saved automatically.',
      'Procedures link to the normal checklists.',
    ],
  },
  {
    version: '0.2.0',
    date: '2026-12-20',
    title: 'Content',
    items: [
      'Lesson briefing, abnormals, procedures and limitations.',
      'Editor for instructors.',
      'Add to the home screen for full screen use.',
    ],
  },
  {
    version: '0.1.0',
    date: '2026-12-20',
    title: 'First version',
    items: [
      'Sign-in with roles Read, Edit and Full access.',
      'Normal checklists to tick line by line.',
      'User management and sign-in history.',
    ],
  },
];

export const APP_VERSION = CHANGES[0].version;
