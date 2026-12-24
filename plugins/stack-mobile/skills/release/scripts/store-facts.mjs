// What Google Play and the App Store require, with the date it starts and the official page that says so. The check makes
// no network call for these, so the facts live here: read every `source` again when CHECKED is old, correct what
// changed, then update CHECKED. A fact without an official page does not belong in this file.

export const CHECKED = "2026-12-24";
/** After this many days store-check.mjs says that the facts need a new look: the stores change several times a year. */
export const STALE_DAYS = 60;

const PLAY = "https://support.google.com/googleplay/android-developer/answer";
export const SOURCES = {
  targetApi: "https://developer.android.com/google/play/requirements/target-sdk",
  pageSize: "https://developer.android.com/guide/practices/page-sizes",
  update: `${PLAY}/18100766`, // policy update of 2026-10-29
  permissions: `${PLAY}/16558241`,
  preview: `${PLAY}/16909972`, // the same policies as they read from 2027 on
  quality: `${PLAY}/18852573`,
  ugc: `${PLAY}/9876937`,
  appleUpcoming: "https://developer.apple.com/news/upcoming-requirements/",
  appleReview: "https://developer.apple.com/app-store/review/guidelines/",
  appleTrader: "https://developer.apple.com/help/app-store-connect/manage-compliance-information/manage-european-union-digital-services-act-trader-requirements/",
  appleAge: "https://developer.apple.com/help/app-store-connect/reference/app-information/age-ratings-values-and-definitions/",
};

export const ANDROID = {
  targetSdk: { min: 36, since: "2026-08-31", source: SOURCES.targetApi },
  // Release builds without R8: only apps above 10 MB (games: 50 MB) of DEX code are measured.
  codeOptimization: { since: "2027-02-15", source: SOURCES.quality },
};

export const IOS = {
  deploymentTarget: { min: 13, since: "2026-09-09", source: SOURCES.appleUpcoming },
  xcode: { min: 26, since: "2026-04-28", source: SOURCES.appleUpcoming },
};

/**
 * Android permissions that need a declaration in Play Console. `since`: the rule starts later. `minTarget`: it applies to
 * apps that target this API level or newer. `instead`: what usually avoids the permission.
 */
const declare = (names, instead, extra = {}) => names.map((name) => ({ name: name.includes(".") ? name : `android.permission.${name}`, instead, source: SOURCES.permissions, ...extra }));
export const PERMISSIONS = [
  ...declare(["ACCESS_BACKGROUND_LOCATION"], "location only while the app is in use"),
  ...declare(["ACCESS_FINE_LOCATION"], "ACCESS_COARSE_LOCATION, or Android's location button for a single request", { since: "2027-01-27", source: SOURCES.update }),
  ...declare(["READ_SMS", "SEND_SMS", "WRITE_SMS", "RECEIVE_SMS", "RECEIVE_MMS", "RECEIVE_WAP_PUSH"], "the SMS Retriever or SMS User Consent API"),
  ...declare(["READ_CALL_LOG", "WRITE_CALL_LOG", "PROCESS_OUTGOING_CALLS"], "another way to verify the account: a phone call is no longer a permitted use from 2027-01-27"),
  ...declare(["READ_MEDIA_IMAGES", "READ_MEDIA_VIDEO"], "the Android photo picker"),
  ...declare(["MANAGE_EXTERNAL_STORAGE"], "the Storage Access Framework"),
  ...declare(["QUERY_ALL_PACKAGES"], "a <queries> element that names the packages"),
  ...declare(["REQUEST_INSTALL_PACKAGES"], "nothing: an app may not update itself outside Play"),
  ...declare(["USE_FULL_SCREEN_INTENT"], "a high-priority notification; only alarm and call apps get this one by default"),
  ...declare(["USE_EXACT_ALARM"], "SCHEDULE_EXACT_ALARM, which the user grants"),
  ...declare(["BODY_SENSORS", "BODY_SENSORS_BACKGROUND"], "the narrower android.permission.health.* permissions"),
  ...declare(["READ_CONTACTS"], "the Android contact picker", { since: "2027-01-27", minTarget: 37, source: SOURCES.preview }),
  ...declare(["ACCESS_LOCAL_NETWORK"], "a system device picker", { since: "2027-08-25", minTarget: 37, source: SOURCES.preview }),
];

/** What no file in the repository can show: questions for the person who owns the store accounts. */
export const BY_HAND = [
  { store: "Play", since: "2026-11-01", text: "trader status is declared in Play Console", source: SOURCES.update },
  { store: "Play", since: "2027-02-01", text: "native libraries support 16 KB memory pages (App bundle explorer shows it); without it an update cannot be released", source: SOURCES.pageSize },
  { store: "Play", since: "2027-02-15", text: "memory use in Android vitals is below the thresholds", source: SOURCES.quality },
  { store: "Play", text: "an app with user content has terms the user accepts, reporting and blocking in the app, and moderation", source: SOURCES.ugc },
  { store: "App Store", since: "2025-02-17", text: "trader status is declared and verified; without it the app is not sold in the EU", source: SOURCES.appleTrader },
  { store: "App Store", since: "2026-01-31", text: "the current age rating questions are answered (chat, user content, advertising, loot boxes, age assurance)", source: SOURCES.appleAge },
  { store: "App Store", text: "an app with user content filters it, takes reports and answers them, blocks users and shows contact information (guideline 1.2)", source: SOURCES.appleReview },
];
