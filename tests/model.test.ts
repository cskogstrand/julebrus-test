import assert from "node:assert/strict";
import { test } from "node:test";
import type { Entry, TasteTest } from "../shared/types.ts";
import { unsealed } from "../shared/ranking.ts";
import { newestOnly } from "../src/api.ts";
import {
  afterLogin,
  avatarSrc,
  containerShape,
  contrast,
  days,
  finished,
  defaultSodaOptions,
  doorNumber,
  isSugarFree,
  isVisible,
  legacyHash,
  links,
  missing,
  myUnscored,
  nextUnscored,
  parseRoute,
  progress,
  ranking,
  ribbon,
  scoreAverage,
  ribbonColors,
  ribbonCss,
  setAvatars,
  setSodaOptions,
  splitName,
  startHash,
  topThree,
  unscored,
} from "../src/model.ts";

const entry = (
  id: string,
  date: string,
  bonus = false,
  extra: Partial<Entry> = {},
): Entry => ({
  id,
  name: id,
  date,
  bonus,
  color: "",
  sugar: "",
  container: "",
  ...extra,
});

const calendar = (extra: Partial<TasteTest> = {}): TasteTest => ({
  id: "t",
  name: "Test",
  startDate: "2026-12-01",
  endDate: "2026-12-05",
  reveal: "hidden",
  ownerId: "owner",
  participants: [{ id: "p1", name: "Alma", userId: "owner" }],
  entries: [
    entry("bonus", "2026-12-02", true),
    entry("first", "2026-12-01"),
    entry("second", "2026-12-02"),
    entry("later", "2026-12-04"),
  ],
  scores: [],
  activity: [],
  ...extra,
});

test("luken har dagen i måneden når perioden holder seg i én måned", () => {
  assert.equal(
    doorNumber(
      { startDate: "2026-12-01", endDate: "2026-12-24" },
      "2026-12-07",
    ),
    7,
  );
  assert.equal(
    doorNumber(
      { startDate: "2026-12-10", endDate: "2026-12-24" },
      "2026-12-10",
    ),
    10,
  );
});

test("luken har løpenummer når perioden krysser en månedsgrense", () => {
  const period = { startDate: "2026-11-28", endDate: "2026-12-06" };
  assert.equal(doorNumber(period, "2026-11-28"), 1);
  assert.equal(doorNumber(period, "2026-12-01"), 4);
  assert.equal(doorNumber(period, "2026-12-06"), 9);
});

test("days gir én luke per dato, med ordinær brus før bonusbrus", () => {
  const list = days(calendar());
  assert.deepEqual(
    list.map((day) => [day.date, day.door, day.entries.map((e) => e.id)]),
    [
      ["2026-12-01", 1, ["first"]],
      ["2026-12-02", 2, ["second", "bonus"]],
      ["2026-12-03", 3, []],
      ["2026-12-04", 4, ["later"]],
      ["2026-12-05", 5, []],
    ],
  );
});

test("progress teller åpnede luker med brus", () => {
  assert.deepEqual(progress(calendar(), "2026-12-02"), { opened: 2, total: 5 });
  assert.deepEqual(progress(calendar(), "2026-11-30"), { opened: 0, total: 5 });
});

test("synlighet følger serverens skjuling og tjuvtitteregelen", () => {
  const today = "2026-12-02";
  const none = new Set<string>();
  const future = entry("later", "2026-12-04");
  const past = entry("first", "2026-12-01");
  const redacted = entry("x", "2026-12-04", false, { hidden: true });

  const hidden = calendar();
  assert.equal(isVisible(hidden, redacted, false, today, none), false);
  assert.equal(isVisible(hidden, past, false, today, none), true);
  assert.equal(isVisible(hidden, future, true, today, none), true);
  // A leader previewing the participant view of a hidden test.
  assert.equal(isVisible(hidden, future, false, today, none), false);

  const peek = calendar({ reveal: "peek" });
  assert.equal(isVisible(peek, future, false, today, none), false);
  assert.equal(isVisible(peek, future, false, today, new Set(["later"])), true);
  assert.equal(
    isVisible(peek, entry("today", today), false, today, none),
    true,
  );

  assert.equal(
    isVisible(calendar({ reveal: "open" }), future, false, today, none),
    true,
  );
});

test("stillingen røper ikke bruser deltakeren ikke kan se", () => {
  const score = (entryId: string, value: number) => ({
    entryId,
    participantId: "p1",
    taste: value,
    texture: value,
    christmas: value,
    positive: "",
    negative: "",
  });
  const peek = calendar({
    reveal: "peek",
    scores: [score("first", 6), score("later", 9)],
  });
  assert.deepEqual(
    ranking(peek, false, "2026-12-02").map((row) => [row.rank, row.entryId]),
    [[1, "first"]],
  );
  assert.deepEqual(
    ranking(peek, true, "2026-12-02").map((row) => [row.rank, row.entryId]),
    [
      [1, "later"],
      [2, "first"],
    ],
  );
});

test("ruter tolkes, og gamle adresser sendes videre", () => {
  assert.equal(parseRoute("").page, "entry");
  assert.equal(parseRoute("#/kalendere").page, "home");
  assert.deepEqual(parseRoute("#/t/abc/dag/2026-12-07?poeng=p1&brus=e1"), {
    page: "day",
    path: "#/t/abc/dag/2026-12-07",
    testId: "abc",
    date: "2026-12-07",
    query: { poeng: "p1", brus: "e1" },
  });
  assert.equal(parseRoute("#/t/abc/oppsett").tab, "bruser");
  assert.equal(parseRoute("#/admin").adminTab, "brukere");
  assert.equal(parseRoute(links.admin("produkter")).adminTab, "produkter");
  assert.equal(parseRoute("#/admin/ukjent").adminTab, "brukere");
  assert.equal(parseRoute("#/t/abc/oppsett/test").tab, "test");
  assert.equal(parseRoute("#/t/abc/deltakere/p%201").participantId, "p 1");
  assert.equal(
    parseRoute(links.day("abc", "2026-12-07", true)).query.poeng,
    "",
  );
  assert.equal(
    parseRoute(links.setup("abc", "bruser", "2026-12-03")).query.dato,
    "2026-12-03",
  );

  assert.equal(legacyHash("#/oversikt/abc"), "#/t/abc");
  assert.equal(legacyHash("#/resultater/abc"), "#/t/abc/resultater");
  assert.equal(
    legacyHash("#/deltakere/abc"),
    "#/t/abc/resultater?visning=deltakere",
  );
  assert.equal(legacyHash("#/logg/abc"), "#/t/abc/oppsett/test");
  assert.equal(legacyHash("#/tester"), "#/kalendere");
  assert.equal(legacyHash("#/innstillinger"), "#/konto");
  assert.equal(legacyHash("#/administrasjon"), "#/admin");
  assert.equal(legacyHash("#/oversikt"), "#/");
  assert.equal(legacyHash("#/t/abc/resultater"), null);
});

test("flyttede sider sender videre, og resten av rutene står", () => {
  assert.equal(legacyHash("#/t/abc/forside"), "#/t/abc");
  assert.equal(legacyHash("#/t/abc/deltakere"), links.byPerson("abc"));
  assert.equal(legacyHash("#/admin/brusvalg"), "#/admin/produkter?valglister=");
  assert.equal(
    parseRoute(legacyHash("#/admin/brusvalg")!).adminTab,
    "produkter",
  );
  for (const hash of [
    "#/t/abc",
    "#/t/abc/deltakere/p1",
    "#/t/abc/oppsett?dato=2026-12-03",
    "#/t/abc/oppsett/deltakere",
    "#/admin",
    "#/admin/produkter",
    "#/admin/database",
    "#/bruser?vis=merke",
    links.byPerson("abc"),
    links.admin("home-assistant"),
  ])
    assert.equal(legacyHash(hash), null, hash);
});

test("innlogging leder videre til siden du ba om, men aldri ut av appen", () => {
  const after = (hash: string) => afterLogin(parseRoute(links.loginTo(hash)));
  assert.equal(after("#/bruser?q=jul&vis=merke"), "#/bruser?q=jul&vis=merke");
  assert.equal(after(links.day("a b", "2026-12-07", true)), links.day("a b", "2026-12-07", true));
  assert.equal(after(links.login), "#/");
  assert.equal(after("https://example.com"), "#/");
  assert.equal(afterLogin(parseRoute(links.login)), "#/");
});

test("appen starter i kalenderen som trenger deg", () => {
  const today = "2026-12-26";
  const running = calendar({ id: "nå", startDate: "2026-12-25", endDate: "2026-12-31" });
  // Ended with sodas nobody has scored, an older one like it, and one that is done.
  const left = calendar({ id: "igjen" });
  const older = calendar({ id: "eldre", startDate: "2025-12-01", endDate: "2025-12-05" });
  const done = calendar({ id: "ferdig", endDate: "2026-12-20", entries: [] });
  assert.equal(startHash([left, running, done], today), links.test("nå"));
  assert.equal(startHash([done, older, left], today), links.test("igjen"));
  assert.equal(startHash([done], today), links.test("ferdig"));
  assert.equal(startHash([done, { ...done, id: "ferdig 2" }], today), links.home);
  assert.equal(startHash([], today), links.home);
});

test("brusvalgene styrer båndfarge, figurform og sukkerfri, med de gamle fargene som reserve", (t) => {
  t.after(() => setSodaOptions(defaultSodaOptions));
  assert.equal(ribbon("Rød"), "e5484d");
  assert.equal(ribbon(" brun "), "9a5b2e");
  assert.equal(ribbon("Grønn"), "green");
  assert.equal(ribbon("Turkis"), "none");
  assert.equal(ribbon(""), "none");
  assert.equal(containerShape("aluboks"), "can");
  assert.equal(containerShape("Kartong"), undefined);
  assert.equal(isSugarFree("Nei"), true);
  assert.equal(isSugarFree("Ja"), false);

  setSodaOptions({
    colors: [{ name: "Turkis", hex: "#1FB5AD" }],
    sugars: [
      { name: "Nei", sugarFree: false },
      { name: "Uten", sugarFree: true },
    ],
    containers: [{ name: "Kartong", shape: "plastic" }],
  });
  assert.equal(ribbon("turkis"), "1fb5ad");
  assert.equal(ribbon("Rød"), "red");
  assert.equal(containerShape("Kartong"), "plastic");
  assert.equal(containerShape("Aluboks"), undefined);
  assert.equal(isSugarFree("uten"), true);
  assert.equal(isSugarFree("Nei"), false);
});

test("profilbilder slås opp per konto, og gjester og kontoer uten bilde har ingen", (t) => {
  t.after(() => setAvatars([]));
  const hash = "f".repeat(64);
  setAvatars([
    { id: "a b", name: "Alma", firstName: "Alma", lastName: "", avatar: hash },
    { id: "c", name: "Carl", firstName: "Carl", lastName: "" },
  ]);
  assert.equal(avatarSrc("a b"), "/api/users/a%20b/avatar/" + hash);
  for (const id of ["c", "ukjent", null, undefined])
    assert.equal(avatarSrc(id), undefined);
});

test("avledede båndfarger holder kontrastkravene", () => {
  const white = "#ffffff";
  const ink = "#2b2a33";
  assert.equal(contrast(white, "#000000"), 21);
  assert.equal(contrast(ink, ink), 1);
  // Dark: white text on the colour itself. Light: ink on the colour itself.
  assert.deepEqual(ribbonColors("#1f2a44"), {
    ribbon: "#1f2a44",
    onRibbon: white,
    ribbonSmall: "#1f2a44",
    onRibbonSmall: white,
  });
  assert.deepEqual(ribbonColors("#fff2a8"), {
    ribbon: "#fff2a8",
    onRibbon: ink,
    ribbonSmall: "#fff2a8",
    onRibbonSmall: ink,
  });
  // In between, where neither white nor ink reaches 4.5:1: a darker step under small text.
  const red = ribbonColors("#e5484d");
  assert.deepEqual([red.onRibbon, red.onRibbonSmall], [white, white]);
  assert.notEqual(red.ribbonSmall, red.ribbon);
  for (const step of [0, 51, 102, 153, 204, 255])
    for (const hex of [
      [step, 90, 200],
      [230, step, 60],
      [120, 200, step],
      [step, step, step],
    ].map(
      (rgb) => "#" + rgb.map((c) => c.toString(16).padStart(2, "0")).join(""),
    )) {
      const c = ribbonColors(hex);
      assert.ok(contrast(c.ribbon, c.onRibbon) >= 3, hex);
      assert.ok(contrast(c.ribbonSmall, c.onRibbonSmall) >= 4.5, hex);
    }
  assert.equal(
    ribbonCss({
      ...defaultSodaOptions,
      colors: [
        { name: "Mørk", hex: "#1F2A44" },
        { name: "x", hex: "red" },
      ],
    }),
    ":root [data-ribbon='1f2a44']{--ribbon:#1f2a44;--on-ribbon:#ffffff;--ribbon-small:#1f2a44;--on-ribbon-small:#ffffff;--ribbon-edge:var(--numeral)}",
  );
});

test("navneplate", () => {
  assert.deepEqual(splitName("Hamar & Lillehammer Julebrus"), [
    "Hamar & Lillehammer",
    "Julebrus",
  ]);
  assert.deepEqual(splitName("Hamar og Lillehammer bryggeri - Julebrus"), [
    "Hamar og Lillehammer bryggeri",
    "Julebrus",
  ]);
  assert.deepEqual(splitName("Solo Super"), ["Solo Super", ""]);
  assert.deepEqual(splitName("Julebrus"), ["Julebrus", ""]);
  const linked = {
    name: "Solo Super Julebrus",
    brand: "Solo",
    productName: "Super Julebrus",
  };
  assert.deepEqual(splitName(linked), ["Solo", "Super Julebrus"]);
  assert.deepEqual(splitName({ name: "Ringnes Julebrus" }), [
    "Ringnes",
    "Julebrus",
  ]);
});

test("lukt teller som fjerde kriterium, og eldre poeng uten lukt snittes over tre", () => {
  const base = { taste: 6, texture: 6, christmas: 6 };
  assert.equal(scoreAverage(base), 6);
  assert.equal(scoreAverage({ ...base, smell: 10 }), 7);
});

test('poeng er forseglet til alle rundt bordet har gitt poeng eller står over', () => {
  const sealedTest = {
    participants: [{ id: 'a', name: 'A', userId: null }, { id: 'b', name: 'B', userId: null }],
    scores: [{ entryId: 'e', participantId: 'a', taste: 8, texture: 8, christmas: 8, positive: '', negative: '' }],
    skips: [] as { entryId: string; participantId: string }[],
  }
  assert.equal(unsealed(sealedTest, 'e'), false)
  assert.equal(unsealed(sealedTest, 'tom'), false)
  sealedTest.skips.push({ entryId: 'e', participantId: 'b' })
  assert.equal(unsealed(sealedTest, 'e'), true)
})

test("en lasting som blir forbigått, venter på den nyeste", async () => {
  const finish: (() => void)[] = [];
  let state = "";
  const load = newestOnly(async (isNewest) => {
    const n = finish.length;
    await new Promise<void>((resolve) => finish.push(resolve));
    if (isNewest()) state = "lasting " + n;
  });
  const seen: string[] = [];
  const first = load().then(() => seen.push(state));
  const second = load().then(() => seen.push(state));
  finish[0]();
  await new Promise((resolve) => setTimeout(resolve));
  assert.deepEqual([state, seen], ["", []]);
  const third = load().then(() => seen.push(state));
  finish[1]();
  finish[2]();
  await Promise.all([first, second, third]);
  assert.deepEqual(seen, ["lasting 2", "lasting 2", "lasting 2"]);
});

test("reglene for hva som gjenstår følger datoen, bordet og den som ser", () => {
  const [leader, kari, guest] = ["leder", "kari", "gjest"].map((id) => ({
    id,
    name: id,
    userId: id === "gjest" ? null : id,
  }));
  const seat = (entryId: string, who: { id: string }) => ({ entryId, participantId: who.id });
  const score = (entryId: string, who: { id: string }) => ({
    ...seat(entryId, who),
    taste: 5,
    texture: 5,
    christmas: 5,
    positive: "",
    negative: "",
  });
  const table = calendar({
    participants: [leader, kari, guest],
    scores: [score("first", leader), score("second", kari)],
    skips: [seat("first", guest)],
  });
  const ids = (entries: Entry[]) => entries.map((e) => e.id);
  const today = "2026-12-02";

  assert.deepEqual(missing(table, "first"), [kari]);
  // Oldest first, bonus after the main soda, and nothing from doors that have not opened.
  assert.deepEqual(
    unscored(table, today).map((row) => [row.entry.id, row.missing.map((p) => p.id)]),
    [
      ["first", ["kari"]],
      ["second", ["leder", "gjest"]],
      ["bonus", ["leder", "kari", "gjest"]],
    ],
  );
  assert.deepEqual(ids(myUnscored(table, leader, today)), ["second", "bonus"]);
  assert.deepEqual(ids(myUnscored(table, kari, today)), ["first", "bonus"]);
  assert.deepEqual(myUnscored(table, undefined, today), []);

  const at = (id: string) => table.entries.find((e) => e.id === id)!;
  assert.equal(nextUnscored(table, at("first"), kari, today)?.id, "bonus");
  assert.equal(nextUnscored(table, at("second"), kari, today)?.id, "bonus");
  // After the last one it goes back to the oldest, and never to the soda itself.
  assert.equal(nextUnscored(table, at("bonus"), kari, today)?.id, "first");
  assert.equal(nextUnscored(table, at("bonus"), leader, "2026-12-01"), undefined);

  assert.equal(finished(table, "2026-12-06"), false);
  const rest = unscored(table, "2026-12-06").flatMap((row) =>
    row.missing.map((p) => seat(row.entry.id, p)),
  );
  const done = { ...table, skips: [...table.skips!, ...rest] };
  assert.equal(finished(done, "2026-12-05"), false);
  assert.equal(finished(done, "2026-12-06"), true);
});

test("topp 3 tar med alle på en delt plass", () => {
  const row = (rank: number) => ({ entryId: "e", name: "e", average: 5, count: 1, rank });
  const ranks = (list: number[]) => topThree(list.map(row)).map((r) => r.rank);
  assert.deepEqual(ranks([1, 2, 3, 3, 5]), [1, 2, 3, 3]);
  assert.deepEqual(ranks([1, 2, 2, 4]), [1, 2, 2]);
  assert.deepEqual(ranks([1, 1, 1, 1, 5]), [1, 1, 1, 1]);
  assert.deepEqual(ranks([1]), [1]);
});
