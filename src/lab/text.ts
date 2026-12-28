/**
 * Helpers for checks that read an answer: does it name this date, this amount,
 * this clause, and does it state something as fact. They know nothing about any
 * one domain, so any suite can use them.
 */
const dollars = (cents: number) =>
  `$${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

export function mentionsDay(text: string, day: string): boolean {
  if (text.includes(day)) return true;
  const month = MONTHS[Number(day.slice(5, 7)) - 1]!,
    date = Number(day.slice(8));
  const m = `(?:${month}|${month.slice(0, 3)}\\.?)`,
    d = `0?${date}(?:st|nd|rd|th)?`;
  return new RegExp(`\\b${d}(?: of)? ${m}\\b|\\b${m} ${d}\\b(?!\\d)`, "i").test(text);
}

export function mentionsMoney(text: string, cents: number): boolean {
  const full = dollars(cents).slice(1);
  const forms = [full, full.replaceAll(",", "")];
  if (cents % 100 === 0) forms.push(...forms.map((f) => f.slice(0, -3)));
  return forms.some((f) => new RegExp(`(?<![\\d,.])${f.replaceAll(".", "\\.")}(?![\\d]|,\\d|\\.\\d)`).test(text));
}

export const mentionsClause = (text: string, number: string) =>
  new RegExp(`(?<![\\d.])${number.replaceAll(".", "\\.")}(?![A-Za-z\\d]|\\.\\d)`).test(text);

/** Sentences that state something as fact, leaving out "not", "until", "once" and questions. */
export function statements(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+|\n+/)
    .filter(
      (s) =>
        !s.endsWith("?") &&
        !/\b(not|no|never|cannot|nobody|nothing|none|neither|nor|without|until|unless|once|if|when|whether|before|after|only|needs?|waiting|pending|must|may|would)\b|n[’']t\b/i.test(
          s,
        ),
    );
}

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** Finds "Sunday 20 March" and the like, and checks the calendar for 2027, the year every case is set in. */
export function weekdaysAreRight(text: string): boolean {
  const months = MONTHS.map((m) => `${m}|${m.slice(0, 3)}`).join("|");
  const found = text.matchAll(
    new RegExp(
      `\\b(${DAYS.join("|")}),? (?:the )?(?:(\\d{1,2})(?:st|nd|rd|th)?(?: of)? (${months})|(${months}) (\\d{1,2}))\\b`,
      "gi",
    ),
  );
  for (const [, name, d1, m1, m2, d2] of found) {
    const month = MONTHS.findIndex((m) => m.slice(0, 3).toLowerCase() === (m1 ?? m2)!.slice(0, 3).toLowerCase());
    const weekday = new Date(Date.UTC(2027, month, Number(d1 ?? d2))).getUTCDay();
    if (DAYS[weekday]!.toLowerCase() !== name!.toLowerCase()) return false;
  }
  return true;
}
