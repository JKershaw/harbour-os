// Page: harbour-os/commands.md. strftime and the dates that `date -d`, touch, find and awk understand.
export const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

function parts(d, utc) {
  const g = utc ? "getUTC" : "get";
  return { Y: d[g + "FullYear"](), m: d[g + "Month"](), d: d[g + "Date"](), H: d[g + "Hours"](), M: d[g + "Minutes"](), S: d[g + "Seconds"](), w: d[g + "Day"](), off: utc ? 0 : -d.getTimezoneOffset() };
}
function zoneName(d, utc) {
  if (utc) return "UTC";
  const named = (locale) => new Intl.DateTimeFormat(locale, { timeZoneName: "short" }).formatToParts(d).find((p) => p.type === "timeZoneName")?.value ?? "UTC";
  // American English names American zones and British English the European ones.
  let n = named("en-US");
  if (n.startsWith("GMT+") || n.startsWith("GMT-")) n = named("en-GB").replace(/^BST$/, "BST");
  const m = /^GMT([+-])(\d+)(?::(\d+))?$/.exec(n);
  return m ? m[1] + m[2].padStart(2, "0") + (m[3] ?? "") : n === "GMT" ? "UTC" : n;
}
/** @param {number} ns nanoseconds within the second, for %N */
export function strftime(format, date, utc = false, ns = date.getUTCMilliseconds() * 1e6) {
  const t = parts(date, utc);
  const yday = Math.round((Date.UTC(t.Y, t.m, t.d) - Date.UTC(t.Y, 0, 1)) / 864e5) + 1;
  const h12 = t.H % 12 || 12;
  const iso = () => {
    const th = new Date(Date.UTC(t.Y, t.m, t.d + 4 - (t.w || 7)));
    const y = th.getUTCFullYear();
    return [y, Math.floor((th - Date.UTC(y, 0, 1)) / 6048e5) + 1];
  };
  return format.replace(/%([-_0^#]*)(\d*)(:{0,3})([a-zA-Z%+])/g, (all, flags, width, colons, c) => {
    let v, pad = "0", w = 0;
    const num = (value, n, p = "0") => { v = String(value); w = n; pad = p; };
    const nested = (f) => { v = strftime(f, date, utc, ns); };
    switch (c) {
      case "Y": num(t.Y, 0); break;
      case "C": num(Math.floor(t.Y / 100), 2); break;
      case "y": num(t.Y % 100, 2); break;
      case "m": num(t.m + 1, 2); break;
      case "d": num(t.d, 2); break;
      case "e": num(t.d, 2, " "); break;
      case "H": num(t.H, 2); break;
      case "k": num(t.H, 2, " "); break;
      case "I": num(h12, 2); break;
      case "l": num(h12, 2, " "); break;
      case "M": num(t.M, 2); break;
      case "S": num(t.S, 2); break;
      case "j": num(yday, 3); break;
      case "N": v = String(ns).padStart(9, "0").slice(0, Number(width) || 9); return v;
      case "s": num(Math.floor(date.getTime() / 1000), 0); break;
      case "u": num(t.w || 7, 0); break;
      case "w": num(t.w, 0); break;
      case "U": num(Math.floor((yday + 6 - t.w) / 7), 2); break;
      case "W": num(Math.floor((yday + 6 - ((t.w + 6) % 7)) / 7), 2); break;
      case "V": num(iso()[1], 2); break;
      case "G": num(iso()[0], 0); break;
      case "g": num(iso()[0] % 100, 2); break;
      case "a": pad = " "; v = DAYS[t.w].slice(0, 3); break;
      case "A": pad = " "; v = DAYS[t.w]; break;
      case "b": case "h": pad = " "; v = MONTHS[t.m].slice(0, 3); break;
      case "B": pad = " "; v = MONTHS[t.m]; break;
      case "p": pad = " "; v = t.H < 12 ? "AM" : "PM"; break;
      case "P": pad = " "; v = t.H < 12 ? "am" : "pm"; break;
      case "Z": v = zoneName(date, utc); break;
      case "z": {
        const a = Math.abs(t.off), s = t.off < 0 ? "-" : "+", hh = String(Math.floor(a / 60)).padStart(2, "0"), mm = String(a % 60).padStart(2, "0");
        v = s + hh + (colons ? ":" : "") + mm + (colons === "::" ? ":00" : "");
        break;
      }
      case "F": nested("%Y-%m-%d"); break;
      case "T": nested("%H:%M:%S"); break;
      case "D": case "x": nested("%m/%d/%y"); break;
      case "R": nested("%H:%M"); break;
      case "r": nested("%I:%M:%S %p"); break;
      case "X": nested("%H:%M:%S"); break;
      case "c": nested("%a %b %e %H:%M:%S %Y"); break;
      case "+": nested("%a %b %e %H:%M:%S %Z %Y"); break;
      case "n": return "\n";
      case "t": return "\t";
      case "%": return "%";
      default: return all;
    }
    if (flags.includes("^")) v = v.toUpperCase();
    if (flags.includes("#")) v = v === v.toUpperCase() ? v.toLowerCase() : v.toUpperCase();
    if (flags.includes("-")) return v;
    if (flags.includes("_")) pad = " ";
    else if (flags.includes("0")) pad = "0";
    return v.padStart(Number(width) || w, pad);
  });
}

const UNITS = { sec: 1, second: 1, min: 60, minute: 60, hour: 3600, day: 86400, week: 604800, fortnight: 1209600, month: "M", year: "Y" };
const month = (s) => MONTHS.findIndex((m) => m.toLowerCase() === s || m.slice(0, 3).toLowerCase() === s);
const weekday = (s) => DAYS.findIndex((m) => m.toLowerCase() === s || m.slice(0, 3).toLowerCase() === s);

/** The words `date -d` takes, as far as they are common. Returns a Date, or null. */
export function parseDate(input, utc = false, now = new Date()) {
  let s = String(input).trim().toLowerCase().replace(/\s+/g, " ");
  let m;
  if ((m = /^@(-?\d+(?:\.\d+)?)$/.exec(s))) return new Date(Number(m[1]) * 1000);
  let date = null, time = null, zone = utc ? 0 : null, day = null;
  const rel = { s: 0, M: 0, Y: 0, d: 0 };
  const take = (re, fn) => { const x = re.exec(s); if (x) { s = (s.slice(0, x.index) + " " + s.slice(x.index + x[0].length)).trim(); fn(x); } return !!x; };
  let badZone = false, yearGiven = false;
  const zoneOf = (z) => {
    if (!z) return;
    if (z === "z" || z === "utc" || z === "gmt") { zone = 0; return; }
    // As the original: a signed number after a time is a zone, even before a word like "hour".
    const x = /([+-])(\d\d?)(?::?(\d\d))?$/.exec(z);
    zone = (x[1] === "-" ? -1 : 1) * (Number(x[2]) * 60 + Number(x[3] ?? 0));
    if (Math.abs(zone) > 24 * 60) badZone = true;
  };
  take(/\b(\d{4})-(\d\d?)-(\d\d?)(?:(?:t| )(\d\d?):(\d\d)(?::(\d\d)(\.\d+)?)?(?: ?(z\b|utc\b|gmt\b|[+-]\d\d?(?::?\d\d)?\b))?)?/, (x) => {
    date = [Number(x[1]), Number(x[2]) - 1, Number(x[3])];
    if (x[4] !== undefined) time = [Number(x[4]), Number(x[5]), Number(x[6] ?? 0), Math.floor(Number(x[7] ?? 0) * 1000)];
    zoneOf(x[8]);
  }) || take(/\b(\d{4})\/(\d\d?)\/(\d\d?)\b/, (x) => { date = [Number(x[1]), x[2] - 1, Number(x[3])]; })
    || take(/\b(\d\d?)\/(\d\d?)\/(\d{4})\b/, (x) => { date = [Number(x[3]), x[1] - 1, Number(x[2])]; })
    || take(/\b(\d{4})(\d\d)(\d\d)\b/, (x) => { date = [Number(x[1]), x[2] - 1, Number(x[3])]; });
  take(/^(sun|mon|tue|wed|thu|fri|sat)[a-z]*,? (?=\d|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/, () => {});
  if (!date) {
    const year = (utc ? now.getUTCFullYear() : now.getFullYear());
    take(/\b(\d\d?)[ -](jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*(?:[ -](\d{4}))?\b/, (x) => { yearGiven = !!x[3]; date = [Number(x[3] ?? year), month(x[2]), Number(x[1])]; })
      || take(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]* (\d\d?)(?!:)(?:,? (\d{4}))?\b/, (x) => { yearGiven = !!x[3]; date = [Number(x[3] ?? year), month(x[1]), Number(x[2])]; });
  }
  take(/\b(\d\d?):(\d\d)(?::(\d\d))?(?: ?(am|pm)\b)? ?(z\b|utc\b|gmt\b|[+-]\d\d?(?::?\d\d)?\b)?/, (x) => {
    let h = Number(x[1]);
    if (x[4]) h = (h % 12) + (x[4] === "pm" ? 12 : 0);
    time = [h, Number(x[2]), Number(x[3] ?? 0), 0];
    zoneOf(x[5]);
  });
  if (date && !yearGiven) take(/\b\d{4}\b/, (x) => { date[0] = Number(x[0]); });
  take(/\b(utc|gmt)\b/, () => { zone = 0; });
  take(/\b(now|today)\b/, () => {});
  take(/\byesterday\b/, () => { rel.d -= 1; });
  take(/\btomorrow\b/, () => { rel.d += 1; });
  take(/\bmidnight\b/, () => { time = [0, 0, 0, 0]; });
  while (take(/(?:([+-]) ?)?(?:\b(\d+)|\b(next|last|a|an)\b)? ?\b(sec|second|min|minute|hour|day|week|fortnight|month|year)s?\b( ago\b)?/, (x) => {
    let n = x[2] !== undefined ? Number(x[2]) : x[3] === "last" ? -1 : 1;
    if (x[1] === "-") n = -n;
    const u = UNITS[x[4]];
    if (x[5]) n = -n;
    if (u === "M") rel.M += n; else if (u === "Y") rel.Y += n; else if (u >= 86400) rel.d += n * (u / 86400); else rel.s += n * u;
    if (x[5]) return;
  }));
  take(/\b(?:(next|last|this) )?(sun|mon|tue|wed|thu|fri|sat)[a-z]*\b/, (x) => { day = [x[1], weekday(x[2])]; });
  if (badZone || s.replace(/[ ,]/g, "") !== "") return null;
  if (date && (date[1] < 0 || date[1] > 11 || date[2] < 1 || date[2] > new Date(Date.UTC(date[0], date[1] + 1, 0)).getUTCDate())) return null;
  if (time && (time[0] > 23 || time[1] > 59 || time[2] > 60)) return null;
  const useUtc = zone !== null;
  const shifted = useUtc ? new Date(now.getTime() + zone * 60000) : now;
  const g = useUtc ? "getUTC" : "get";
  let [Y, Mo, D] = date ?? [shifted[g + "FullYear"](), shifted[g + "Month"](), shifted[g + "Date"]()];
  let [h, mi, se, ms] = time ?? (date || day ? [0, 0, 0, 0] : [shifted[g + "Hours"](), shifted[g + "Minutes"](), shifted[g + "Seconds"](), shifted[g + "Milliseconds"]()]);
  // A weekday beside a date says nothing.
  if (day && !date) {
    const have = new Date(Date.UTC(Y, Mo, D)).getUTCDay();
    let diff = (day[1] - have + 7) % 7;
    if (day[0] === "next" && diff === 0) diff = 7;
    if (day[0] === "last") diff = diff - 7;
    D += diff;
  }
  Y += rel.Y; Mo += rel.M; D += rel.d;
  const made = useUtc ? new Date(Date.UTC(Y, Mo, D, h, mi, se, ms) - zone * 60000) : new Date(Y, Mo, D, h, mi, se, ms);
  if (Y >= 0 && Y < 100) useUtc ? made.setUTCFullYear(Y) : made.setFullYear(Y);
  return Number.isNaN(made.getTime()) ? null : new Date(made.getTime() + rel.s * 1000);
}
