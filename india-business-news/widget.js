// India business: the latest India-only business headlines from Indian business papers, newest first. Each story opens its article.
const FEEDS = [
  ["https://economictimes.indiatimes.com/news/economy/rssfeeds/1373380680.cms", "Economic Times"],
  ["https://economictimes.indiatimes.com/industry/rssfeeds/13352306.cms", "Economic Times"],
  ["https://www.livemint.com/rss/economy", "Mint"],
  ["https://www.livemint.com/rss/companies", "Mint"],
  ["https://www.thehindubusinessline.com/economy/feeder/default.rss", "BusinessLine"],
  ["https://www.thehindubusinessline.com/companies/feeder/default.rss", "BusinessLine"],
];
// India only: the India sections of these papers, less stories about markets and governments abroad that name nothing Indian.
const ABROAD = /\b(Wall Street|Nasdaq|Dow Jones|S&P 500|FTSE|Nikkei|Hang Seng|Eurozone|Fed|ECB|Bank of (Japan|England)|Trump|China|Chinese|Beijing|Washington|Europe|European|Britain|UK|US|Japan|Germany|Pakistan)\b/;
const HOME = /India|Indian|Sensex|Nifty|RBI|rupee|₹|\bRs\b|crore|lakh|Dalal|SEBI|\bNSE\b|\bBSE\b|\bGST\b|Mumbai|Delhi|Bengaluru|Chennai|Hyderabad|Kolkata|Tata|Reliance|Adani|Infosys|HDFC|ICICI|\bSBI\b/i;
const india = title => !ABROAD.test(title) || HOME.test(title);
const HOUR = 3600000, SAFFRON = "#FF9933", GREEN = "#138808", MIDDLE = { light: "#E4E4E4", dark: "#FFFFFF" };

// RSS: the items of a feed, as {title, url, at, src}
const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const clean = s => String(s || "").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/<[^>]+>/g, "")
  .replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) => e[0] === "#" ? String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : +e.slice(1)) : ENT[e.toLowerCase()] ?? m)
  .replace(/\s+/g, " ").trim();
const tag = (xml, name) => { const m = xml.match(new RegExp("<" + name + "(?:\\s[^>]*)?>([\\s\\S]*?)</" + name + ">", "i")); return m ? clean(m[1]) : ""; };
const parse = (xml, src, now) => (String(xml).match(/<item[\s>][\s\S]*?<\/item>/gi) || []).map(it => {
  const url = (tag(it, "link") || tag(it, "guid")).replace(/^http:\/\//, "https://"), at = Date.parse(tag(it, "pubDate").replace(/\bIST\b/, "+0530"));
  return { title: tag(it, "title"), url, at: at > 0 ? Math.min(at, now) : 0, src };
}).filter(s => s.title && /^https:\/\/[^\/?#]/.test(s.url));

// from start.js, as they are
const DAY = 86400000;
const dayAt = (year, month, day) => Date.UTC(year, month - 1, day) / DAY;
const FORMATS = new Map(), formatOf = (locale, options) => { const key = locale + JSON.stringify(options); if (!FORMATS.has(key)) FORMATS.set(key, new Intl.DateTimeFormat(locale, options)); return FORMATS.get(key); };
const dayOf = (when, zone) => {
  if (typeof when === "string" && /^\d{4}-\d{2}-\d{2}([T ][\d:.]+)?$/.test(when)) return dayAt(+when.slice(0, 4), +when.slice(5, 7), +when.slice(8, 10));
  if (typeof when === "number" && Math.abs(when) < 1e7) return when;
  const date = new Date(typeof when === "number" && when >= 1e9 && when < 4e9 ? when * 1000 : when ?? NaN), p = {};
  if (isNaN(date)) return NaN;
  for (const { type, value } of formatOf("en-US", { timeZone: zone, year: "numeric", month: "numeric", day: "numeric" }).formatToParts(date)) p[type] = +value;
  return dayAt(p.year, p.month, p.day);
};
const FULL = { maxWidth: "infinity", maxHeight: "infinity" };
const system = ({ ground = { light: "#FFFFFF", dark: "#1F1F1F" }, well = { light: "#F4F4F4", dark: "#2C2C2C" }, ink = { light: "#1A1A1A", dark: "#EFEFEF" }, gray = { light: "#1A1A1AB3", dark: "#EFEFEFB3" }, accent = ink, muted = { light: "#1A1A1A9E", dark: "#EFEFEF8C" } } = {}) => {
  const t = (s, font, weight, o = {}) => Text(String(s), { font, weight, color: ink, lineLimit: 1, ...o }), pill = (label, color, { icon, font = 15, ...o }) => HStack({ spacing: 6, clip: "capsule", ...o }, icon ? Icon(icon, { font: 17, weight: "semibold", color }) : null, t(label, font, "semibold", { color, padding: { trailing: icon ? 4 : 0 } }));
  return { ground, well, ink, gray, accent, muted, t, second: (s, font = 15, o = {}) => t(s, font, "regular", { color: gray, ...o }),
    main: (label, action, args, o = {}) => Button({ action, args }, pill(label, ground, { height: 40, padding: { horizontal: 16 }, background: ink, ...o })),
    quiet: (label, action, args, o = {}) => Button({ action, args }, pill(label, ink, { height: 32, padding: { horizontal: 12 }, border: { color: { color: ink, opacity: 0.2 }, width: 1 }, ...o })),
    round: (icon, label, action, args, o = {}) => Button({ action, args }, Icon(icon, { label, font: 17, color: gray, width: 32, height: 32, ...o })),
    tile: (name, o = {}) => Icon(name, { font: 20, color: accent, width: 36, height: 36, background: well, cornerRadius: 12, ...o }),
    hero: (label, value, font = 34, o = {}) => VStack({ align: "leading", spacing: 2 }, t(label, 15, "regular", { color: gray }), t(value, font, "bold", { contentTransition: "numericText", accentable: true, ...o })),
    pair: (title, line, font = 15, o = {}) => VStack({ align: "leading", spacing: font > 13 ? 6 : 4, maxWidth: "infinity", frameAlign: "leading" }, t(title, font, "semibold", o), line ? t(line, font, "regular", { color: gray, ...o }) : null),
    chip: (value, font = 15, o = {}) => t(value, font, "bold", { color: ground, background: accent, cornerRadius: 10, height: 36, padding: { horizontal: 8 }, ...o }),
    box: (o, ...kids) => VStack({ align: "leading", spacing: 6, padding: 12, background: well, cornerRadius: 16, ...o }, kids),
    root: { containerBackground: { linear: [ground, ground] }, tint: accent, color: ink, lineGap: 3, padding: 4, ...FULL } }; };
const { ink, accent, muted, t, second, round, root } = system({ ground: { light: "#FFFFFF", dark: "#121417" }, well: { light: "#F2F2F0", dark: "#1D2024" }, ink: { light: "#111111", dark: "#F2F2F2" }, gray: { light: "#111111B3", dark: "#F2F2F2B3" }, muted: { light: "#1111119E", dark: "#F2F2F28C" }, accent: { light: "#137A0B", dark: "#4CC764" } });
const INK25 = { light: "#11111140", dark: "#F2F2F240" };
const LEFT = { textAlign: "leading", maxWidth: "infinity", frameAlign: "leading" };
const need = (n, w, s) => Math.ceil(n * s * 0.52 / (w * 0.88)), room = (h, s) => Math.floor((h + 3) / (s * 1.2 + 3));
const fit = (n, w, h, sizes, strict) => sizes.find(s => need(n, w, s) <= room(h, s)) || (strict ? 0 : sizes[sizes.length - 1]);

// The motif: a small flag of India in 3 bands leads the masthead.
const flag = () => VStack({ spacing: 0, width: 18, height: 12, cornerRadius: 2 }, [SAFFRON, MIDDLE, GREEN].map(c => Rectangle({ fill: c, height: 4 })));
const when = (at, ctx) => !at ? "" : dayOf(at, ctx.timeZone) === dayOf(ctx.now, ctx.timeZone)
  ? formatOf(ctx.locale, { timeZone: ctx.timeZone, hour: "numeric", minute: "2-digit", ...(ctx.units?.hours ? { hour12: ctx.units.hours === 12 } : {}) }).format(at)
  : formatOf(ctx.locale, { timeZone: ctx.timeZone, day: "numeric", month: "short" }).format(at);

widget = {
  layout: 2,
  initialState: { stories: [], at: 0 }, refreshMinutes: 30,
  async load(ctx) {
    const got = await Promise.all(FEEDS.map(([url, src]) => fetch(url).then(r => (r.ok ? r.text() : "")).then(x => parse(x, src, ctx.now)).catch(() => [])));
    const seen = new Set(), all = [];
    for (const s of got.flat().sort((a, b) => b.at - a.at)) {
      const key = s.title.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 48);
      if (seen.has(key) || !india(s.title) || s.title.length > 90) continue;   // over 90 characters a headline cannot show whole in small
      seen.add(key); all.push(s);
    }
    if (!all.length) throw new Error("No stories from the papers");
    ctx.state.stories = all.slice(0, 30); ctx.state.at = ctx.now;
  },
  leftOut: { small: ["refresh"] },
  actions: { async refresh(ctx) { await widget.load(ctx); } },
  render(ctx) {
    const W = ctx.width, H = ctx.height, f = ctx.family, w = W - 40, list = ctx.state.stories || [], top = list[0], xl = f === "extraLarge", tall = f === "large" || xl;
    const base = { ...root, spacing: 0, align: "leading" }, headed = { ...base, padding: { horizontal: 4, bottom: 4 } };
    const note = (s, o = {}) => second(s.src + " · " + when(s.at, ctx), 13, { color: s === top ? accent : muted, ...o });
    const title = (s, size, lines, o = {}) => t(s.title, size, "semibold", { lineLimit: lines, ...LEFT, ...o });
    const masthead = (name, size, o = {}) => [flag(), t(name, size, "semibold", { minScale: 0.8, ...LEFT, ...o })];
    if (!top) return VStack(base, HStack({ spacing: 8 }, flag(), second(f === "small" ? "India" : "India business", 15)), Spacer(),
      t(ctx.loadError ? "No stories now" : "Loading headlines", tall ? 28 : f === "small" ? 17 : 20, "semibold", { lineLimit: 2, ...LEFT }),
      second(ctx.loadError ? "Again soon" : "One moment", 15, { padding: { top: 4 } }));
    const longest = Math.max(...list.map(s => s.title.length));
    const again = round("arrow-clockwise", "Refresh", "refresh", {}, { frameAlign: "trailing" });
    const head = (name, size, o = {}, text = {}) => Header({ height: 32, spacing: 8, ...o }, masthead(name, size, text));

    // small: 1 story a page, its whole title alone (medium and larger open the stories)
    if (f === "small") {
      const h = H - 68, size = need(longest, w, 15) <= Math.floor(h / 18) ? 15 : 13;
      return VStack(headed, List({ id: "news", spacing: 0 }, head("India", 15, { spacing: 6 }, { weight: "regular", color: muted }),
        list.map(s => title(s, size, Math.floor(h / (size * 1.2)), { lineGap: 0, height: h, frameAlign: "bottomLeading" }))));
    }
    // medium: 2 stories a page when every title fits 2 lines, else 1 story with its paper and time
    if (f === "medium") {
      const h = H - 68, two = list.every(s => need(s.title.length, w, 13) <= 2), size = fit(longest, w, h - 24, [15, 13]);
      const row = s => Link(s.url, two
        ? HStack({ height: h / 2, maxWidth: "infinity" }, title(s, 13, 2))
        : VStack({ align: "leading", spacing: 0, height: h, maxWidth: "infinity" }, title(s, size, room(h - 24, size)), Spacer({ minLength: 6 }), note(s, { font: size })));
      return ZStack({ ...headed, align: "topTrailing" }, List({ id: "news", spacing: 0 }, head("India business", 17, { padding: { trailing: 32 } }), list.map(row)), again);
    }
    // large and extraLarge: rows of a title (as many lines as the longest needs, 3 at most) over its paper and time, filling the room
    const bl = Math.min(3, Math.max(1, need(longest, w, 13))), fill = area => area / Math.max(1, Math.floor(area / (bl * 15.6 + 24)));
    const brief = rh => s => Link(s.url, VStack({ align: "leading", spacing: 4, height: rh, maxWidth: "infinity" }, title(s, 13, bl, { lineGap: 0 }), note(s)));
    if (!xl) return ZStack({ ...headed, align: "topTrailing" }, List({ id: "news", spacing: 0 }, head("India business", 17, { padding: { trailing: 32 } }), list.map(brief(fill(H - 68)))), again);

    // extraLarge adds the flow of the news: stories in each of the last 12 hours, the current hour solid
    const hours = Array.from({ length: 12 }, (_, i) => list.filter(s => s.at > ctx.now - (12 - i) * HOUR && s.at <= ctx.now - (11 - i) * HOUR).length);
    const most = Math.max(1, ...hours), bw = (w - 11 * 6) / 12;
    const flow = VStack({ align: "leading", spacing: 4, padding: { top: 8 } },
      HStack({ align: "bottom", spacing: 6, height: 32, label: hours.reduce((a, b) => a + b, 0) + " stories in the last 12 hours" }, hours.map((n, i) =>
        Capsule({ fill: n ? accent : INK25, opacity: n && i < 11 ? 0.55 : 1, width: bw, height: Math.max(bw, n / most * 32), accentable: i === 11 }))),
      HStack({ height: 16 }, second("12 h ago", 13, { color: muted }), Spacer(), second("Stories each hour", 13), Spacer(), second("Now", 13, { color: muted })));
    const date = formatOf(ctx.locale, { timeZone: ctx.timeZone, weekday: "short", day: "numeric", month: "short" }).format(ctx.now);
    return VStack({ ...base, padding: { horizontal: 4, top: 4, bottom: 4 } },
      HStack({ spacing: 8, height: 24 }, masthead("India business", 17), second(date, 17, { color: muted, fixedSize: true })), flow,
      ZStack({ align: "topTrailing", padding: { top: 12 } }, List({ id: "news", spacing: 0 }, Header({ height: 32, padding: { trailing: 32 } }, t("Latest stories", 17, "semibold", { minScale: 0.8, ...LEFT })), list.map(brief(fill(H - 168)))), again));
  },
};
