/* ==========================================================================
   Mindkeep — Data Layer, Categories, Currencies & Persistence
   ========================================================================== */

(function (global) {
  const STORAGE_KEY = "mindkeep_tax_state_v1";

  const CURRENCIES = [
    { code: "NOK", label: "NOK", symbol: "kr", locale: "nb-NO" },
    { code: "DKK", label: "DKK", symbol: "kr", locale: "da-DK" },
    { code: "EUR", label: "EUR", symbol: "€", locale: "nb-NO" },
    { code: "SEK", label: "SEK", symbol: "kr", locale: "sv-SE" },
    { code: "USD", label: "USD", symbol: "$", locale: "en-US" },
    { code: "GBP", label: "GBP", symbol: "£", locale: "en-GB" },
  ];

  const CATEGORIES = [
    {
      id: "home-office",
      name: "Hjemmekontor",
      icon: "home",
      keywords: ["internet", "broadband", "fiber", "telenor", "telia", "altibox", "desk", "chair", "ikea", "electricity", "strøm", "office", "kontor", "rent", "hjemmekontor"],
    },
    {
      id: "software",
      name: "Programvare & verktøy",
      icon: "laptop",
      keywords: ["software", "saas", "figma", "notion", "github", "adobe", "microsoft", "openai", "google", "icloud", "domain", "hosting", "vercel", "aws", "hetzner", "app", "subscription", "lisens", "programvare"],
    },
    {
      id: "travel",
      name: "Jobbreise",
      icon: "plane",
      keywords: ["flight", "fly", "sas", "norwegian", "hotel", "hotell", "airbnb", "conference", "konferanse", "dsb", "taxi", "uber", "bolt", "airport", "flytoget", "trip", "reise", "jobbreise"],
    },
    {
      id: "commute",
      name: "Pendling & transport",
      icon: "train-front",
      keywords: ["commute", "pendling", "ruter", "vy", "nsb", "metro", "tram", "bus", "train", "tog", "parking", "parkering", "toll", "bompenger", "easypark", "reb", "rejsekort", "billett"],
    },
    {
      id: "equipment",
      name: "Utstyr",
      icon: "headphones",
      keywords: ["equipment", "utstyr", "laptop", "macbook", "monitor", "skjerm", "keyboard", "tastatur", "mouse", "headphone", "elkjøp", "power", "komplett", "elgiganten", "proshop", "apple", "phone", "mobil", "hardware"],
    },
    {
      id: "union",
      name: "Fagforening",
      icon: "users",
      keywords: ["union", "fagforening", "tekna", "nito", "lo", "akademikerne", "ida", "dues", "kontingent", "membership", "medlemskap"],
    },
    {
      id: "health",
      name: "Helse & medisin",
      icon: "stethoscope",
      keywords: ["health", "medical", "doctor", "lege", "dentist", "tannlege", "pharmacy", "apotek", "vitus", "clinic", "klinikk", "physio", "fysio", "optician", "briller", "specsavers", "helse"],
    },
    {
      id: "charity",
      name: "Veldedighet & gaver",
      icon: "heart",
      keywords: ["charity", "donation", "gave", "røde kors", "red cross", "unicef", "amnesty", "kirkens", "kreftforeningen", "redd barna", "veldedighet", "velgørenhed"],
    },
    {
      id: "education",
      name: "Bøker & utdanning",
      icon: "book-open",
      keywords: ["book", "bok", "course", "kurs", "udemy", "coursera", "workshop", "seminar", "tuition", "ark", "norli", "saxo", "education", "utdanning"],
    },
    {
      id: "other",
      name: "Annet",
      icon: "receipt-text",
      keywords: [],
    },
  ];

  // Crisp Lucide stroke icon paths (24x24 viewBox, rounded caps/joins)
  const ICON_PATHS = {
    home: `<path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>`,
    laptop: `<path d="M20 16V7a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v9m16 0H4m16 0 1.28 2.55a1 1 0 0 1-.9 1.45H3.62a1 1 0 0 1-.9-1.45L4 16"/>`,
    plane: `<path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z"/>`,
    "train-front": `<path d="M8 3.1V7a4 4 0 0 0 8 0V3.1"/><path d="m9 15-1-1"/><path d="m15 15 1-1"/><path d="M9 19c-2.8 0-5-2.2-5-5v-4a8 8 0 0 1 16 0v4c0 2.8-2.2 5-5 5Z"/><path d="m8 19-2 3"/><path d="m16 19 2 3"/>`,
    headphones: `<path d="M3 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a9 9 0 0 1 18 0v7a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3"/>`,
    users: `<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>`,
    stethoscope: `<path d="M11 2v2"/><path d="M5 2v2"/><path d="M5 3H4a2 2 0 0 0-2 2v4a6 6 0 0 0 12 0V5a2 2 0 0 0-2-2h-1"/><path d="M8 15a6 6 0 0 0 12 0v-3"/><circle cx="20" cy="10" r="2"/>`,
    heart: `<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/>`,
    "book-open": `<path d="M12 7v14"/><path d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"/>`,
    "receipt-text": `<path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z"/><path d="M14 8H8"/><path d="M16 12H8"/><path d="M13 16H8"/>`,
    "file-text": `<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 9H8"/><path d="M16 13H8"/><path d="M16 17H8"/>`,
    paperclip: `<path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48"/>`,
    sparkles: `<path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/><path d="M20 3v4"/><path d="M22 5h-4"/>`,
    "sliders-horizontal": `<line x1="21" x2="14" y1="4" y2="4"/><line x1="10" x2="3" y1="4" y2="4"/><line x1="21" x2="12" y1="12" y2="12"/><line x1="8" x2="3" y1="12" y2="12"/><line x1="21" x2="16" y1="20" y2="20"/><line x1="12" x2="3" y1="20" y2="20"/><line x1="14" x2="14" y1="2" y2="6"/><line x1="8" x2="8" y1="10" y2="14"/><line x1="16" x2="16" y1="18" y2="22"/>`,
    "external-link": `<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>`,
    download: `<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/>`,
    eye: `<path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"/><circle cx="12" cy="12" r="3"/>`,
    "chevron-right": `<path d="m9 18 6-6-6-6"/>`,
    "calendar-days": `<path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/><path d="M8 14h.01"/><path d="M12 14h.01"/><path d="M16 14h.01"/><path d="M8 18h.01"/><path d="M12 18h.01"/><path d="M16 18h.01"/>`,
    "map-pin": `<path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/>`,
    check: `<path d="M20 6 9 17l-5-5"/>`,
    copy: `<rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>`,
    "refresh-cw": `<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>`,
    pencil: `<path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/><path d="m15 5 4 4"/>`,
    "trash-2": `<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><line x1="10" x2="10" y1="11" y2="17"/><line x1="14" x2="14" y1="11" y2="17"/>`,
    "arrow-right": `<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>`,
    x: `<path d="M18 6 6 18"/><path d="m6 6 12 12"/>`,
  };

  function iconSvg(name, sizeClass = "ui-icon-md") {
    const body = ICON_PATHS[name] || ICON_PATHS["receipt-text"];
    return `<svg class="ui-icon ${sizeClass}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
  }

  const CATEGORY_MAP = Object.fromEntries(CATEGORIES.map((c) => [c.id, c]));

  function getCategory(id) {
    return CATEGORY_MAP[id] || CATEGORY_MAP.other;
  }

  function formatMoney(amount, currency) {
    const num = Number(amount) || 0;
    const formatted = new Intl.NumberFormat("nb-NO", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(num);
    return `${currency} ${formatted}`;
  }

  function formatDateShort(isoDate) {
    if (!isoDate) return "";
    const d = new Date(isoDate + "T00:00:00");
    if (Number.isNaN(d.getTime())) return isoDate;
    return d.toLocaleDateString("nb-NO", { day: "numeric", month: "short", year: "numeric" });
  }

  function todayIso() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, "0");
    const d = String(now.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  function createId(prefix = "id") {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  }

  function createSampleReceipts() {
    return [
      {
        id: "rcp_sample_1",
        merchant: "Altibox Fiber Internet",
        amount: 649,
        currency: "NOK",
        category: "home-office",
        date: "2026-11-28",
        taxYear: "2026",
        status: "deductible",
        note: "Monthly home office internet invoice",
        attachment: { name: "altibox-nov-2026.pdf", type: "application/pdf", dataUrl: null },
        createdAt: 1795824000000,
      },
      {
        id: "rcp_sample_2",
        merchant: "Elkjøp — Dell 27\" Monitor",
        amount: 4290,
        currency: "NOK",
        category: "equipment",
        date: "2026-10-14",
        taxYear: "2026",
        status: "deductible",
        note: "External display for remote work desk",
        attachment: { name: "elkjop-monitor-receipt.pdf", type: "application/pdf", dataUrl: null },
        createdAt: 1791936000000,
      },
      {
        id: "rcp_sample_3",
        merchant: "Vy Commute Pass",
        amount: 1280,
        currency: "NOK",
        category: "commute",
        date: "2026-11-01",
        taxYear: "2026",
        status: "deductible",
        note: "Monthly rail pass Oslo–Asker",
        attachment: null,
        createdAt: 1793491200000,
      },
      {
        id: "rcp_sample_4",
        merchant: "Tekna Union Dues",
        amount: 465,
        currency: "NOK",
        category: "union",
        date: "2026-12-01",
        taxYear: "2026",
        status: "deductible",
        note: "Annual tax-deductible union membership fee",
        attachment: { name: "tekna-kontingent-2026.pdf", type: "application/pdf", dataUrl: null },
        createdAt: 1796083200000,
      },
      {
        id: "rcp_sample_5",
        merchant: "Røde Kors Donation",
        amount: 1500,
        currency: "NOK",
        category: "charity",
        date: "2026-09-20",
        taxYear: "2026",
        status: "deductible",
        note: "Approved charity contribution receipt",
        attachment: { name: "rodekors-kvittering.pdf", type: "application/pdf", dataUrl: null },
        createdAt: 1789862400000,
      },
      {
        id: "rcp_sample_6",
        merchant: "DSB Train Copenhagen",
        amount: 418,
        currency: "DKK",
        category: "travel",
        date: "2026-10-08",
        taxYear: "2026",
        status: "deductible",
        note: "Client workshop trip in Denmark",
        attachment: { name: "dsb-ticket-cph.pdf", type: "application/pdf", dataUrl: null },
        createdAt: 1791417600000,
      },
      {
        id: "rcp_sample_7",
        merchant: "Scandic Kødbyen Hotel",
        amount: 1890,
        currency: "DKK",
        category: "travel",
        date: "2026-10-09",
        taxYear: "2026",
        status: "deductible",
        note: "1 night stay for Copenhagen conference",
        attachment: { name: "scandic-folio-dkk.pdf", type: "application/pdf", dataUrl: null },
        createdAt: 1791504000000,
      },
      {
        id: "rcp_sample_8",
        merchant: "Saxo Technical Books",
        amount: 345.5,
        currency: "DKK",
        category: "education",
        date: "2026-08-22",
        taxYear: "2026",
        status: "review",
        note: "Reference book bought in Denmark",
        attachment: null,
        createdAt: 1787356800000,
      },
      {
        id: "rcp_sample_9",
        merchant: "Figma Professional",
        amount: 15,
        currency: "EUR",
        category: "software",
        date: "2026-12-03",
        taxYear: "2026",
        status: "deductible",
        note: "Monthly design & documentation software",
        attachment: { name: "figma-invoice-dec.pdf", type: "application/pdf", dataUrl: null },
        createdAt: 1796256000000,
      },
      {
        id: "rcp_sample_10",
        merchant: "Hetzner Cloud Server",
        amount: 24.9,
        currency: "EUR",
        category: "software",
        date: "2026-11-30",
        taxYear: "2026",
        status: "deductible",
        note: "EU cloud hosting invoice",
        attachment: { name: "hetzner-2026-11.pdf", type: "application/pdf", dataUrl: null },
        createdAt: 1795996800000,
      },
      {
        id: "rcp_sample_11",
        merchant: "Power — Wireless Keyboard",
        amount: 1199,
        currency: "NOK",
        category: "equipment",
        date: "2025-11-18",
        taxYear: "2025",
        status: "deductible",
        note: "Previous tax year equipment",
        attachment: null,
        createdAt: 1763424000000,
      },
    ];
  }

  const COUNTRY_META = {
    DK: { code: "DK", name: "Danmark", short: "DK" },
    NO: { code: "NO", name: "Norge", short: "NO" },
    OTHER: { code: "OTHER", name: "Annet", short: "OT" },
  };

  function expandDateRange(startIso, endIso) {
    if (!startIso) return [];
    const s = new Date(startIso + "T00:00:00");
    const e = new Date((endIso || startIso) + "T00:00:00");
    if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime())) return [];
    const from = s <= e ? s : e;
    const to = s <= e ? e : s;
    const out = [];
    const cur = new Date(from);
    let guard = 0;
    while (cur <= to && guard < 366) {
      const y = cur.getFullYear();
      const m = String(cur.getMonth() + 1).padStart(2, "0");
      const d = String(cur.getDate()).padStart(2, "0");
      out.push(`${y}-${m}-${d}`);
      cur.setDate(cur.getDate() + 1);
      guard++;
    }
    return out;
  }

  function createSampleCountryDays() {
    // Clean starter split (~70% DK / 30% NO) matching Dec 2026 workdays
    const map = {};
    [1, 2, 3, 4, 7, 8, 9, 10, 14, 15, 16, 17, 18, 21, 22].forEach((d) => {
      map[`2026-12-${String(d).padStart(2, "0")}`] = "DK";
    });
    [11, 23, 24, 28, 29, 30].forEach((d) => {
      map[`2026-12-${String(d).padStart(2, "0")}`] = "NO";
    });
    return map;
  }

  const CHAT_ROLES = [
    {
      id: "general",
      label: "Generell",
      shortLabel: "Generell",
      placeholder: "Send en kvittering eller spør om noe...",
    },
    {
      id: "skat",
      label: "skat.dk",
      shortLabel: "skat.dk",
      placeholder: "Spør skat.dk om dansk skatt, 04.012 og fradrag...",
    },
    {
      id: "skatteetaten",
      label: "skatteetaten.no",
      shortLabel: "skatteetaten",
      placeholder: "Spør skatteetaten.no om norsk skatt og fradrag...",
    },
  ];

  function createDefaultTodos() {
    return [
      { id: "todo_payslips", text: "Last opp alle lønnsslipper for året", done: false },
      { id: "todo_days", text: "Registrer arbeidsdager i Danmark og Norge", done: false },
      { id: "todo_union", text: "Legg til årsoppgave for fagforening / A-kasse", done: false },
      { id: "todo_a1", text: "Kontroller A1-skjema for trygdetilhørighet", done: false },
      { id: "todo_filing", text: "Sjekk Blankett 04.012 (DK) og Skattemeldingen (NO)", done: false },
    ];
  }

  function defaultState() {
    return {
      profileName: "Alex",
      defaultCurrency: "NOK",
      activeTaxYear: "2026",
      activeChatRole: "general",
      geminiApiKey: "",
      geminiModel: "gemini-4-hydrogen",
      taxProfile: null,
      taxReportSummary: null,
      personalizeMessages: [],
      countryDays: createSampleCountryDays(),
      receipts: createSampleReceipts(),
      payslips: [],
      todos: createDefaultTodos(),
      messages: [],
    };
  }

  function loadState() {
    try {
      const raw = global.localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultState();
      const parsed = JSON.parse(raw);
      return {
        ...defaultState(),
        ...parsed,
        activeChatRole: ["general", "skat", "skatteetaten"].includes(parsed.activeChatRole)
          ? parsed.activeChatRole
          : "general",
        countryDays: parsed.countryDays && typeof parsed.countryDays === "object" ? parsed.countryDays : createSampleCountryDays(),
        receipts: Array.isArray(parsed.receipts) ? parsed.receipts : createSampleReceipts(),
        payslips: Array.isArray(parsed.payslips) ? parsed.payslips : [],
        todos: Array.isArray(parsed.todos) ? parsed.todos : createDefaultTodos(),
        messages: Array.isArray(parsed.messages) ? parsed.messages : [],
      };
    } catch {
      return defaultState();
    }
  }

  function saveState(state) {
    try {
      global.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Computes strictly divided totals per currency.
   * Never sums different currencies together.
   */
  function groupByCurrency(receipts) {
    const map = new Map();
    for (const r of receipts) {
      const cur = (r.currency || "NOK").toUpperCase();
      if (!map.has(cur)) {
        map.set(cur, {
          currency: cur,
          total: 0,
          deductibleTotal: 0,
          count: 0,
          categories: new Map(),
        });
      }
      const bucket = map.get(cur);
      const amt = Number(r.amount) || 0;
      bucket.total += amt;
      if (r.status === "deductible") bucket.deductibleTotal += amt;
      bucket.count += 1;

      const catId = r.category || "other";
      if (!bucket.categories.has(catId)) {
        bucket.categories.set(catId, {
          category: getCategory(catId),
          total: 0,
          items: [],
        });
      }
      const catBucket = bucket.categories.get(catId);
      catBucket.total += amt;
      catBucket.items.push(r);
    }

    const preferredOrder = ["NOK", "DKK", "EUR", "SEK", "USD", "GBP"];
    return Array.from(map.values())
      .map((bucket) => ({
        ...bucket,
        categories: Array.from(bucket.categories.values())
          .map((cb) => ({
            ...cb,
            items: cb.items.sort((a, b) => (b.date || "").localeCompare(a.date || "")),
          }))
          .sort((a, b) => b.total - a.total),
      }))
      .sort((a, b) => {
        const ai = preferredOrder.indexOf(a.currency);
        const bi = preferredOrder.indexOf(b.currency);
        if (ai !== -1 && bi !== -1) return ai - bi;
        if (ai !== -1) return -1;
        if (bi !== -1) return 1;
        return a.currency.localeCompare(b.currency);
      });
  }

  /**
   * Computes strictly divided payslip totals (gross, taxWithheld, net) per currency.
   */
  function groupPayslipsByCurrency(payslips) {
    const map = new Map();
    for (const p of payslips || []) {
      const cur = (p.currency || "NOK").toUpperCase();
      if (!map.has(cur)) {
        map.set(cur, {
          currency: cur,
          gross: 0,
          taxWithheld: 0,
          net: 0,
          socialSecurity: 0,
          pensionEmployee: 0,
          count: 0,
          items: [],
        });
      }
      const b = map.get(cur);
      b.gross += Number(p.gross) || 0;
      b.taxWithheld += Number(p.taxWithheld) || 0;
      b.net += Number(p.net) || 0;
      b.socialSecurity += Number(p.socialSecurity) || 0;
      b.pensionEmployee += Number(p.pensionEmployee) || 0;
      b.count += 1;
      b.items.push(p);
    }

    const preferredOrder = ["NOK", "DKK", "EUR", "SEK", "USD", "GBP"];
    return Array.from(map.values())
      .map((b) => ({
        ...b,
        effectiveTaxRate: b.gross > 0 ? Math.round((b.taxWithheld / b.gross) * 1000) / 10 : 0,
        items: b.items.sort((a, b2) => (b2.period || b2.date || "").localeCompare(a.period || a.date || "")),
      }))
      .sort((a, b) => {
        const ai = preferredOrder.indexOf(a.currency);
        const bi = preferredOrder.indexOf(b.currency);
        if (ai !== -1 && bi !== -1) return ai - bi;
        if (ai !== -1) return -1;
        if (bi !== -1) return 1;
        return a.currency.localeCompare(b.currency);
      });
  }

  function getChatRole(id) {
    return CHAT_ROLES.find((r) => r.id === id) || CHAT_ROLES[0];
  }

  global.MindkeepData = {
    STORAGE_KEY,
    CURRENCIES,
    CATEGORIES,
    COUNTRY_META,
    CHAT_ROLES,
    getChatRole,
    getCategory,
    iconSvg,
    formatMoney,
    formatDateShort,
    todayIso,
    expandDateRange,
    createSampleCountryDays,
    createId,
    createSampleReceipts,
    createDefaultTodos,
    defaultState,
    loadState,
    saveState,
    groupByCurrency,
    groupPayslipsByCurrency,
  };
})(window);
