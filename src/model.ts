import type {
  AppState,
  Entry,
  Lowered,
  Participant,
  Score,
  SodaOptions,
  TasteTest,
  User,
} from "../shared/types.ts";
import { osloToday } from "../shared/date.ts";
import { defaultSodaOptions } from "../shared/options.ts";
import { avatarUrl, photoUrl, productPhotoUrl } from "../shared/photo.ts";
import { criteria, dateLabel, points } from "./format.ts";
import { finished, missing, scoreAverage, standings, unscored, unsealed } from "../shared/ranking.ts";
import type { Ahead } from "../shared/ranking.ts";

// ---- Routes ----

export interface Route {
  page:
    | "entry"
    | "home"
    | "new"
    | "login"
    | "account"
    | "admin"
    | "sodas"
    | "calendar"
    | "day"
    | "results"
    | "people"
    | "setup";
  // The hash without its query, e.g. "#/t/abc/dag/2026-12-07".
  path: string;
  testId?: string;
  date?: string;
  participantId?: string;
  tab?: "bruser" | "deltakere" | "test";
  adminTab?: AdminTab;
  query: Record<string, string>;
}

export const adminTabs = ["brukere", "produkter", "home-assistant", "database"] as const;
export type AdminTab = (typeof adminTabs)[number];

const globalPages: Record<string, Route["page"]> = {
  kalendere: "home",
  ny: "new",
  "logg-inn": "login",
  konto: "account",
  bruser: "sodas",
};

function decode(part: string) {
  try {
    return decodeURIComponent(part);
  } catch {
    return part;
  }
}

export function parseRoute(hash: string): Route {
  const [path, search = ""] = hash.replace(/^#/, "").split("?");
  const base = {
    path: "#" + path,
    query: Object.fromEntries(new URLSearchParams(search)),
  };
  const [, a, b, c, d] = path.split("/").map(decode);
  if (a === "admin")
    return {
      ...base,
      page: "admin",
      adminTab: adminTabs.find((tab) => tab === b) ?? "brukere",
    };
  if (globalPages[a] && !b) return { ...base, page: globalPages[a] };
  if (a !== "t" || !b) return { ...base, page: "entry" };
  const test = { ...base, testId: b };
  if (c === "dag" && /^\d{4}-\d{2}-\d{2}$/.test(d ?? ""))
    return { ...test, page: "day", date: d };
  if (c === "resultater") return { ...test, page: "results" };
  if (c === "deltakere")
    return { ...test, page: "people", participantId: d || undefined };
  if (c === "oppsett")
    return {
      ...test,
      page: "setup",
      tab: d === "deltakere" || d === "test" ? d : "bruser",
    };
  return { ...test, page: "calendar" };
}

// Hashes of pages that have moved. Returns the new hash, or null when the hash is current.
export function legacyHash(hash: string): string | null {
  const [, slug, id, page, person] = hash.replace(/^#/, "").split("?")[0].split("/");
  const test = id ? "#/t/" + id : "#/";
  if (slug === "t" && id && page === "forside") return test;
  if (slug === "t" && id && page === "deltakere" && !person)
    return test + byPerson;
  if (slug === "admin" && id === "brusvalg") return "#/admin/produkter?valglister=";
  switch (slug) {
    case "oversikt":
    case "kalender":
      return test;
    case "resultater":
      return id ? test + "/resultater" : test;
    case "deltakere":
      return id ? test + byPerson : test;
    case "logg":
      return id ? test + "/oppsett/test" : test;
    case "tester":
      return "#/kalendere";
    case "innstillinger":
      return "#/konto";
    case "administrasjon":
      return "#/admin";
  }
  return null;
}

const byPerson = "/resultater?visning=deltakere";
const testHash = (testId: string) => "#/t/" + encodeURIComponent(testId);

export const links = {
  home: "#/kalendere",
  create: "#/ny",
  login: "#/logg-inn",
  // Logging in leads on to `hash`.
  loginTo: (hash: string) => "#/logg-inn?til=" + encodeURIComponent(hash),
  account: "#/konto",
  admin: (tab: AdminTab = "brukere") =>
    "#/admin" + (tab === "brukere" ? "" : "/" + tab),
  // Every soda the viewer can see across calendars; the query holds its filters, sorting and selection.
  sodas: (query: Record<string, string> = {}) => {
    const search = new URLSearchParams(query).toString();
    return "#/bruser" + (search ? "?" + search : "");
  },
  test: testHash,
  // `score` opens the score sheet: for that participant, or for the viewer when it is `true`.
  day(
    testId: string,
    date: string,
    score?: { entryId?: string; participantId?: string } | true,
  ) {
    const query = new URLSearchParams();
    if (score)
      query.set("poeng", score === true ? "" : (score.participantId ?? ""));
    if (score && score !== true && score.entryId)
      query.set("brus", score.entryId);
    return testHash(testId) + "/dag/" + date + (score ? "?" + query : "");
  },
  // The doors as the participants see them, for the test leader.
  preview: (testId: string) => testHash(testId) + "?vis=deltaker",
  results: (testId: string) => testHash(testId) + "/resultater",
  // The points each participant has given, side by side.
  byPerson: (testId: string) => testHash(testId) + byPerson,
  people: (testId: string, participantId: string) =>
    testHash(testId) + "/deltakere/" + encodeURIComponent(participantId),
  // `date` opens the dialog for that date's door.
  setup: (
    testId: string,
    tab: "bruser" | "deltakere" | "test" = "bruser",
    date?: string,
  ) =>
    testHash(testId) +
    "/oppsett" +
    (tab === "bruser" ? "" : "/" + tab) +
    (date ? "?dato=" + date : ""),
};

// Where the login page leads: the page asked for before logging in, else the start page.
export function afterLogin(login: Route) {
  const to = login.query.til ?? "";
  return to.startsWith("#/") && parseRoute(to).page !== "login" ? to : "#/";
}

// ---- Page props ----

export interface PageProps {
  state: AppState;
  // Calendars the viewer can see, newest first.
  tests: TasteTest[];
  // The viewer's participant in the current test.
  me?: Participant;
  // Leader or admin of the current test: may also score for every participant.
  canManage: boolean;
  today: string;
  route: Route;
  go: (hash: string, replace?: boolean) => void;
  reload: () => Promise<void>;
  notify: (message: string, error?: boolean) => void;
  // Saves in the current test and resolves when the new state is loaded. `previous` is the score the sheet
  // was opened with, null for none: the server refuses to save over one that changed since.
  // `lower` gives up tens on other sodas in the same save.
  saveScore: (score: Score & { previous?: Score | null; lower?: Lowered[] }) => Promise<void>;
  // Reveals a closed door on this device (peek rule) and re-renders.
  peek: (entryId: string) => void;
  // Where a door's back link leads: the page the viewer opened it from, if any.
  back?: { href: string; label: string };
}

export type TestPageProps = PageProps & { test: TasteTest };

// ---- Dates and doors ----

const dayMs = 86_400_000;
const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(to) - Date.parse(from)) / dayMs);

export function addDays(date: string, n: number) {
  return new Date(Date.parse(date) + n * dayMs).toISOString().slice(0, 10);
}

type Period = Pick<TasteTest, "startDate" | "endDate">;

// Day of the month when the period stays inside one month, otherwise the running number from the first day.
export function doorNumber(test: Period, date: string) {
  return test.startDate.slice(0, 7) === test.endDate.slice(0, 7)
    ? Number(date.slice(8))
    : daysBetween(test.startDate, date) + 1;
}

export interface Day {
  date: string;
  door: number;
  // Ordinary soda first, then bonus sodas.
  entries: Entry[];
}

export function days(test: TasteTest): Day[] {
  const byDate = new Map<string, Entry[]>();
  for (const entry of test.entries)
    byDate.set(entry.date, [...(byDate.get(entry.date) ?? []), entry]);
  const result: Day[] = [];
  for (let date = test.startDate; date <= test.endDate; date = addDays(date, 1))
    result.push({
      date,
      door: doorNumber(test, date),
      entries: (byDate.get(date) ?? []).sort(
        (a, b) => Number(a.bonus) - Number(b.bonus),
      ),
    });
  return result;
}

export type Status = "planned" | "running" | "ended";
export const statusLabel: Record<Status, string> = {
  planned: "Planlagt",
  running: "Pågår",
  ended: "Avsluttet",
};
export function testStatus(test: Period, today = osloToday()): Status {
  return today < test.startDate
    ? "planned"
    : today > test.endDate
      ? "ended"
      : "running";
}

export const doorCount = (test: Period) =>
  daysBetween(test.startDate, test.endDate) + 1;

// Where the app opens: the calendar that is running, else the last ended one with sodas left to score,
// else the only calendar, else the list.
export function startHash(tests: TasteTest[], today = osloToday()) {
  const test =
    tests.find((t) => testStatus(t, today) === "running") ??
    tests
      .filter((t) => testStatus(t, today) === "ended" && unscored(t, today).length)
      .sort((a, b) => b.endDate.localeCompare(a.endDate))[0] ??
    (tests.length === 1 ? tests[0] : undefined);
  return test ? links.test(test.id) : links.home;
}

// Doors with a soda that have opened so far, out of all dates in the period.
export function progress(test: TasteTest, today = osloToday()) {
  const opened = new Set(
    test.entries.filter((e) => e.date <= today).map((e) => e.date),
  );
  return { opened: opened.size, total: doorCount(test) };
}

// ---- Soda options ----

export { defaultSodaOptions };

// The installation's lists of colours, sugar values and containers. Kept here because mascots, badges
// and facts all over the app look values up without props.
let sodaOptions = defaultSodaOptions;
export function setSodaOptions(options: SodaOptions) {
  sodaOptions = options;
}

const fold = (text: string) => text.trim().toLocaleLowerCase("nb");
// The list's entry for a value stored on a soda, whatever its case.
export const listed = <T extends { name: string }>(list: T[], value: string) =>
  list.find((option) => fold(option.name) === fold(value));

export const containerShape = (container: string) =>
  listed(sodaOptions.containers, container)?.shape;
export const isSugarFree = (sugar: string) =>
  listed(sodaOptions.sugars, sugar)?.sugarFree ?? sugar === "Nei";

// ---- Account pictures ----

// The picture of every account that has one, by user id. Kept here like the soda options: badges all over
// the app look a participant's picture up without props.
let avatars = new Map<string, string>();
export function setAvatars(users: AppState["users"]) {
  avatars = new Map(
    users.flatMap((user) => (user.avatar ? [[user.id, user.avatar]] : [])),
  );
}

// Where the account's picture is served. Undefined for guests and accounts without a picture.
export function avatarSrc(userId?: string | null) {
  const hash = userId ? avatars.get(userId) : undefined;
  return userId && hash ? avatarUrl(userId, hash) : undefined;
}

// ---- Looks ----

// Colours from before the lists existed, for sodas whose stored colour is no longer listed.
const ribbons: Record<string, string> = {
  rød: "red",
  brun: "brown",
  oransje: "orange",
  lilla: "purple",
  gul: "yellow",
  grønn: "green",
  rosa: "pink",
  blå: "blue",
};
// Value for a `data-ribbon` attribute, which sets the --ribbon colours: the hex digits of a listed colour
// (rules from ribbonCss), else a colour the stylesheet knows, else 'none'.
export const ribbon = (color: string) =>
  listed(sodaOptions.colors, color)?.hex.slice(1).toLowerCase() ??
  ribbons[fold(color)] ??
  "none";

const white = "#ffffff";
const ink = "#2b2a33";
const channels = (hex: string) =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

function luminance(hex: string) {
  const [r, g, b] = channels(hex).map((value) => {
    const c = value / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

// WCAG contrast ratio between two "#rrggbb" colours.
export function contrast(a: string, b: string) {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
}

const scaled = (hex: string, share: number) =>
  "#" +
  channels(hex)
    .map((value) =>
      Math.round(value * share)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("");

// The four ribbon values for a soda colour. Graphics and large text sit on the colour itself, with
// whichever of white and ink reaches 3:1. Small text needs 4.5:1: the colour with white, else with ink,
// else a darker step of the colour with white.
export function ribbonColors(hex: string) {
  const main = {
    ribbon: hex,
    onRibbon: contrast(hex, white) >= 3 ? white : ink,
  };
  if (contrast(hex, white) >= 4.5)
    return { ...main, ribbonSmall: hex, onRibbonSmall: white };
  if (contrast(hex, ink) >= 4.5)
    return { ...main, ribbonSmall: hex, onRibbonSmall: ink };
  let share = 0.98;
  while (contrast(scaled(hex, share), white) < 4.5) share -= 0.02;
  return { ...main, ribbonSmall: scaled(hex, share), onRibbonSmall: white };
}

export const faint = (hex: string) =>
  contrast(hex, "#ffffff") < 1.5 || contrast(hex, "#252230") < 1.5;

// One rule per listed colour. `:root` lifts them above the stylesheet's own [data-ribbon] rules.
export function ribbonCss(options: SodaOptions) {
  return options.colors
    .map((color) => color.hex.toLowerCase())
    .filter((hex) => /^#[0-9a-f]{6}$/.test(hex))
    .map((hex) => {
      const c = ribbonColors(hex);
      // A colour close to either theme's card surface would vanish as a mascot: give it an edge.
      const edge = faint(hex) ? ";--ribbon-edge:var(--numeral)" : "";
      return `:root [data-ribbon='${hex.slice(1)}']{--ribbon:${c.ribbon};--on-ribbon:${c.onRibbon};--ribbon-small:${c.ribbonSmall};--on-ribbon-small:${c.onRibbonSmall}${edge}}`;
    })
    .join("\n");
}

// Value for a `data-pastel` attribute on a `.cell`, rotating by door index (0-based).
export const pastel = (index: number) =>
  (["mint", "sky", "butter", "pink"] as const)[index % 4];

export type SodaName = Pick<Entry, "name" | "brand" | "productName">;

// "Ringnes Julebrus" reads as "Ringnes" with "Julebrus" as the second line of a name plate. A soda linked
// to a product reads as its brand and product name.
export function splitName(
  soda: string | SodaName,
): [main: string, rest: string] {
  if (typeof soda !== "string" && soda.brand && soda.productName)
    return [soda.brand, soda.productName];
  const name = typeof soda === "string" ? soda : soda.name;
  const match = /^(.+?)[\s\-–,:]+(jule\S+)$/i.exec(name.trim());
  return match ? [match[1], match[2]] : [name.trim(), ""];
}

// ---- Viewer ----

export function canManage(test: TasteTest, user: User | null) {
  return !!user && (user.role === "admin" || test.ownerId === user.id);
}

// Account holders by first name, unless two in the test share it. Guests keep the name they were given.
export function withFirstNames(
  test: TasteTest,
  firstNames: Map<string, string>,
): TasteTest {
  const first = (p: Participant) =>
    (p.userId && firstNames.get(p.userId)) || p.name;
  const seen = new Map<string, number>();
  for (const p of test.participants)
    seen.set(fold(first(p)), (seen.get(fold(first(p))) ?? 0) + 1);
  return {
    ...test,
    participants: test.participants.map((p) =>
      seen.get(fold(first(p)))! > 1 ? p : { ...p, name: first(p) },
    ),
  };
}

export function viewerParticipant(test: TasteTest, user: User | null) {
  return user ? test.participants.find((p) => p.userId === user.id) : undefined;
}

const peekKey = (testId: string) => "brusklubben.peek." + testId;
const peekCache = new Map<string, Set<string>>();

// Entry ids the viewer has peeked at on this device.
export function peeked(testId: string): ReadonlySet<string> {
  let ids = peekCache.get(testId);
  if (!ids) {
    ids = new Set();
    try {
      const saved: unknown = JSON.parse(
        window.localStorage.getItem(peekKey(testId)) ?? "[]",
      );
      if (Array.isArray(saved))
        for (const id of saved) if (typeof id === "string") ids.add(id);
    } catch {
      /* No storage: peeks last until the page is closed. */
    }
    peekCache.set(testId, ids);
  }
  return ids;
}

export function peek(testId: string, entryId: string) {
  const ids = new Set(peeked(testId)).add(entryId);
  peekCache.set(testId, ids);
  try {
    window.localStorage.setItem(peekKey(testId), JSON.stringify([...ids]));
  } catch {
    /* See peeked(). */
  }
}

// May this viewer see the soda behind the entry? Pass manage=false (and an empty set) to preview a participant's view.
export function isVisible(
  test: TasteTest,
  entry: Entry,
  manage: boolean,
  today = osloToday(),
  peekedIds = peeked(test.id),
) {
  if (entry.hidden) return false;
  if (manage || entry.date <= today || test.reveal === "open") return true;
  return test.reveal === "peek" && peekedIds.has(entry.id);
}

export function visibleEntries(
  test: TasteTest,
  manage: boolean,
  today = osloToday(),
) {
  return test.entries.filter((entry) => isVisible(test, entry, manage, today));
}

// ---- Scores ----

export { scoreAverage };

export function average(scores: Score[]) {
  return scores.length
    ? scores.reduce((sum, s) => sum + scoreAverage(s), 0) / scores.length
    : null;
}

export const scoresFor = (test: TasteTest, entryId: string) =>
  test.scores.filter((score) => score.entryId === entryId);

// Every participant with their score for the entry, or undefined while they are waiting.
// People sitting the soda out are left out, unless `withSkipped` lists them with `skipped`.
export function roundTable(
  test: TasteTest,
  entryId: string,
  withSkipped = false,
) {
  const scores = scoresFor(test, entryId);
  const out = new Set(
    test.skips?.filter((s) => s.entryId === entryId).map((s) => s.participantId),
  );
  return test.participants.flatMap((participant) => {
    const skipped = out.has(participant.id);
    if (skipped && !withSkipped) return [];
    const score = scores.find((s) => s.participantId === participant.id);
    return [{ participant, score, skipped }];
  });
}

export type Standing = ReturnType<typeof standings>[number];

export { finished, missing, unscored, unsealed };

// The sodas `me` is missing on, in the order of `unscored`. `me` is the viewer's own participant, also for a
// test leader who takes part. Empty for a viewer who does not.
export const myUnscored = (test: TasteTest, me?: Participant, today = osloToday()) =>
  unscored(test, today).flatMap((row) =>
    row.missing.some((p) => p.id === me?.id) ? [row.entry] : [],
  );

// The soda for `me` to score after this one: the next they are missing on, wrapping round to the oldest.
export function nextUnscored(
  test: TasteTest,
  entry: Entry,
  me?: Participant,
  today = osloToday(),
): Entry | undefined {
  const mine = myUnscored(test, me, today).filter((e) => e.id !== entry.id);
  const later = (e: Entry) =>
    e.date === entry.date ? Number(e.bonus) >= Number(entry.bonus) : e.date > entry.date;
  return mine.find(later) ?? mine[0];
}

// Scored by some, still waiting on others: the soda shows a lock instead of its points.
export const sealed = (test: TasteTest, entryId: string) =>
  test.scores.some((s) => s.entryId === entryId) && !unsealed(test, entryId);

// Sitting out a soda the table is done with: only the test leader or an administrator can bring them back.
export const satOut = (test: TasteTest, entryId: string, participantId: string) =>
  unsealed(test, entryId) &&
  !!test.skips?.some((s) => s.entryId === entryId && s.participantId === participantId);

// Does the viewer see this score's points? Their own always, the others' once the soda is unsealed.
export const shows = (test: TasteTest, score: Score, meId?: string) =>
  score.participantId === meId || unsealed(test, score.entryId);

// Places over the sodas this viewer may see, best first. Unscored sodas are not in the list.
export function ranking(
  test: TasteTest,
  manage: boolean,
  today = osloToday(),
): Standing[] {
  return standings({ ...test, entries: visibleEntries(test, manage, today) }, today);
}

// The three best places of a ranking. A shared place brings everyone on it, so there may be more than three rows.
export const topThree = <T extends { rank: number }>(rows: T[]) => rows.filter((row) => row.rank <= 3);

// Why a row is ahead of the next place when their points look the same: "Foran på smak". `rows` hold them all.
export function aheadText(row: Place, rows: Place[]) {
  if (row.ahead === "pick") return "Valgt av testlederen";
  if (row.ahead !== "average")
    return criteria.flatMap(([key, label]) =>
      key === row.ahead ? ["Foran på " + label.toLowerCase()] : [],
    )[0];
  const next = Math.min(...rows.flatMap((other) => (other.rank! > row.rank! ? [other.rank!] : [])));
  const same = rows.some((other) => other.rank === next && points(other.average!) === points(row.average!));
  return same ? "Foran på desimalene" : undefined;
}
type Place = { rank: number | null; average: number | null; ahead?: Ahead };

// ---- Product photos ----

// The latest state, kept here like the account pictures: a soda's portrait anywhere in the app falls back on
// its product's photo, and opens the product's photos, without props.
let photoState: Pick<AppState, "products" | "tests" | "user"> = {
  products: [],
  tests: [],
  user: null,
};
export function setPhotoState(state: AppState) {
  photoState = state;
}

export interface PhotoItem {
  id: string;
  src: string;
  // Where the photo came from: "Julebrustesten 2025 · luke 8", or "Lagt til 2. des. 2026".
  caption: string;
  entryId?: string;
}

// The product's photos newest first, the first being the product photo. Photos from doors this device keeps
// closed are left out, like the doors.
export function productPhotos(productId: string): PhotoItem[] {
  const product = photoState.products.find((p) => p.id === productId);
  return (product?.photos ?? []).flatMap((photo) => {
    // Without a soda of its own, a photo from an older database is placed by a soda showing it.
    const test = photoState.tests.find((t) =>
      photo.testId
        ? t.id === photo.testId
        : t.entries.some((e) => e.productId === productId && e.photoId === photo.id),
    );
    const entry = test?.entries.find((e) =>
      photo.entryId ? e.id === photo.entryId : e.productId === productId && e.photoId === photo.id,
    );
    if (test && entry && !isVisible(test, entry, canManage(test, photoState.user))) return [];
    return [
      {
        id: photo.id,
        src: productPhotoUrl(productId, photo.id),
        caption: test
          ? test.name + " · luke " + doorNumber(test, entry?.date ?? photo.date)
          : "Lagt til " + dateLabel(photo.date, { day: "numeric", month: "short", year: "numeric" }),
        entryId: entry?.id,
      },
    ];
  });
}

// Where a soda's own photo is served: from its product, or for a soda without one from its test.
export function sodaPhotoSrc(entry: Pick<Entry, "photoId" | "productId">, testId?: string) {
  if (!entry.photoId) return undefined;
  if (entry.productId) return productPhotoUrl(entry.productId, entry.photoId);
  return testId ? photoUrl(testId, entry.photoId) : undefined;
}
