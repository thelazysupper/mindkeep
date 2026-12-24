/* ==========================================================================
   Mindkeep — Client-Side Receipt & Natural-Language Query Parser
   Extracts amount, currency (NOK/DKK/EUR/SEK/USD/GBP), merchant,
   tax category, and date; also recognizes summary / filter questions.
   ========================================================================== */

(function (global) {
  const { CATEGORIES, todayIso } = global.MindkeepData;

  function detectCurrency(text, fallback = "NOK") {
    const upper = text.toUpperCase();
    const explicit = upper.match(/\b(NOK|DKK|SEK|EUR|USD|GBP)\b/);
    if (explicit) return explicit[1];
    if (/€/.test(text)) return "EUR";
    if (/£/.test(text)) return "GBP";
    if (/\$/.test(text)) return "USD";
    if (/\b(?:dkr|dk)\b/i.test(text)) return "DKK";
    if (/\b(?:skr|sek)\b/i.test(text)) return "SEK";
    if (/\b(?:nkr|kr)\b/i.test(text)) return fallback === "DKK" || fallback === "SEK" ? fallback : "NOK";
    return fallback;
  }

  function parseNumericValue(raw) {
    let cleaned = raw.trim().replace(/\s+/g, "");
    const lastComma = cleaned.lastIndexOf(",");
    const lastDot = cleaned.lastIndexOf(".");
    if (lastComma > -1 && lastDot > -1) {
      if (lastComma > lastDot) {
        cleaned = cleaned.replace(/\./g, "").replace(",", ".");
      } else {
        cleaned = cleaned.replace(/,/g, "");
      }
    } else if (lastComma > -1) {
      const decimals = cleaned.length - lastComma - 1;
      cleaned = decimals === 2 || decimals === 1 ? cleaned.replace(",", ".") : cleaned.replace(/,/g, "");
    }
    const num = Number.parseFloat(cleaned);
    return Number.isFinite(num) && num > 0 ? num : null;
  }

  function extractAmount(text) {
    // Match patterns like "1 250,50 kr", "NOK 420", "€15.00", "420.50 DKK", "349"
    const currencyAware = [
      /(?:NOK|DKK|SEK|EUR|USD|GBP|€|£|\$)\s*(\d{1,3}(?:[\s.,]\d{3})*(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?)/i,
      /(\d{1,3}(?:[\s.,]\d{3})*(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?)\s*(?:NOK|DKK|SEK|EUR|USD|GBP|kr|nkr|dkr|€|£|\$)/i,
    ];
    for (const re of currencyAware) {
      const m = text.match(re);
      if (m) {
        const val = parseNumericValue(m[1]);
        if (val !== null) return { amount: val, rawMatch: m[0] };
      }
    }
    // Strip ISO dates (YYYY-MM-DD) before looking for a bare number
    const noDates = text.replace(/\b20\d{2}-\d{2}-\d{2}\b/g, " ").replace(/\b\d{1,2}[./]\d{1,2}[./]20\d{2}\b/g, " ");
    const bare = noDates.match(/\b(\d+(?:[.,]\d{1,2})?)\b/);
    if (bare) {
      const val = parseNumericValue(bare[1]);
      if (val !== null && val < 10000000 && !(val >= 2020 && val <= 2030 && bare[1].length === 4)) {
        return { amount: val, rawMatch: bare[0] };
      }
    }
    return { amount: null, rawMatch: "" };
  }

  function extractDate(text) {
    const iso = text.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
    if (iso) return iso[1];
    const eu = text.match(/\b(\d{1,2})[./](\d{1,2})[./](20\d{2})\b/);
    if (eu) {
      const d = eu[1].padStart(2, "0");
      const m = eu[2].padStart(2, "0");
      return `${eu[3]}-${m}-${d}`;
    }
    if (/\byesterday\b/i.test(text)) {
      const dt = new Date();
      dt.setDate(dt.getDate() - 1);
      return dt.toISOString().slice(0, 10);
    }
    return todayIso();
  }

  function detectCategory(text) {
    const lower = text.toLowerCase();
    for (const cat of CATEGORIES) {
      if (cat.id === "other") continue;
      if (lower.includes(cat.name.toLowerCase())) return cat.id;
      for (const kw of cat.keywords) {
        if (lower.includes(kw)) return cat.id;
      }
    }
    return "other";
  }

  function cleanMerchant(text, rawAmountMatch, fallbackName) {
    let cleaned = text;
    if (rawAmountMatch) cleaned = cleaned.replace(rawAmountMatch, " ");
    cleaned = cleaned
      .replace(/\b20\d{2}-\d{2}-\d{2}\b/g, " ")
      .replace(/\b\d{1,2}[./]\d{1,2}[./]20\d{2}\b/g, " ")
      .replace(/\b(NOK|DKK|SEK|EUR|USD|GBP|kr|nkr|dkr)\b/gi, " ")
      .replace(/\b(today|yesterday|receipt|invoice|kvittering|log|add|send|save|for|on|in|from)\b/gi, " ")
      .replace(/\s+-\s+|\s+/g, " ")
      .replace(/^[,.\-–:\s]+|[,.\-–:\s]+$/g, "")
      .trim();

    if (!cleaned) return fallbackName || "Uploaded receipt";
    // Capitalize first letter nicely
    return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
  }

  function isTaxRuleQuestion(lower) {
    return /\b(skat\.dk|skatteetaten|tastselv|skattemeldingen|04\.012|rubrik|minstefradrag|fradrag|fradragsrett|rejsefradrag|reisefradrag|kørselsfradrag|pendler|fagforening|fagforeningsfradrag|velgørenhed|veldedighet|gavefradrag|hjemmekontor|dobbeltbeskatning|a1|trygd|social security|skatteplikt|skattesats|dokumentasjon|kvittering\?|overføre|grense|grenser|regler|reglene|skatt|skatteregel)\b/.test(
      lower
    );
  }

  function isSummaryQuestion(lower) {
    return (
      /\b(total|totals|totaler|summary|oppsummering|overview|oversikt|overblik|how much|hvor mye|hvor meget|export|eksporter|liste|list)\b/.test(
        lower
      ) && !isTaxRuleQuestion(lower)
    );
  }

  function detectIntent(text) {
    const lower = text.toLowerCase().trim();
    const startsAsQuestion = /^(show|total|totals|summary|overview|how much|what is|what's|what|when|why|can i|can|do i|list|help|status|export|vis|totaler|oversikt|overblik|hvor mye|hvor meget|hjelp|hjælp|oppsummering|hva|hvad|hvordan|hvornår|når|hvorfor|kan|kan jeg|må|må jeg|får|får jeg|er det|hvilke|hvilken|hvilket)\b/.test(
      lower
    );
    const hasQuestionMark = lower.endsWith("?");

    if (/\b(help|hjelp|hjælp)\b/.test(lower) && (hasQuestionMark || startsAsQuestion)) {
      return { type: "help" };
    }

    if (isSummaryQuestion(lower) && (hasQuestionMark || startsAsQuestion)) {
      const curMatch = lower.toUpperCase().match(/\b(NOK|DKK|SEK|EUR|USD|GBP)\b/);
      const catId = detectCategory(lower);
      return {
        type: "summary",
        currencyFilter: curMatch ? curMatch[1] : null,
        categoryFilter: catId !== "other" ? catId : null,
      };
    }

    if ((hasQuestionMark || startsAsQuestion) && isTaxRuleQuestion(lower)) {
      return { type: "tax_qa", query: text };
    }

    if (hasQuestionMark || startsAsQuestion) {
      // Avoid logging bare questions as receipts; route generic questions with currency/category to summary, else tax_qa
      const curMatch = lower.toUpperCase().match(/\b(NOK|DKK|SEK|EUR|USD|GBP)\b/);
      const catId = detectCategory(lower);
      if (curMatch || catId !== "other") {
        return {
          type: "summary",
          currencyFilter: curMatch ? curMatch[1] : null,
          categoryFilter: catId !== "other" ? catId : null,
        };
      }
      return { type: "tax_qa", query: text };
    }

    return { type: "receipt" };
  }

  function detectTravelSuggestion(text, fallbackDate, currency, category) {
    const lower = (text || "").toLowerCase();
    const isTravel =
      category === "travel" ||
      /\b(flight|fly|sas|norwegian|klm|hotel|hotell|scandic|thon|clarion|airbnb|dsb|vy|train|tog|ferry|dfds|color line|trip|reise|conference|konferanse|copenhagen|københavn|oslo|bergen|trondheim|aarhus|odense|denmark|norway|danmark|norge)\b/i.test(
        lower
      );
    if (!isTravel) return null;

    // Detect country from explicit city/country cues, else currency
    let country = "OTHER";
    if (/\b(copenhagen|københavn|cph|aarhus|odense|denmark|danmark|dsb|rejsekort)\b/i.test(lower)) {
      country = "DK";
    } else if (/\b(oslo|osl|bergen|trondheim|stavanger|norway|norge|vy|flytoget|nsb)\b/i.test(lower)) {
      country = "NO";
    } else if (currency === "DKK") {
      country = "DK";
    } else if (currency === "NOK") {
      country = "NO";
    } else {
      return null;
    }

    // Detect ISO date range (e.g. "2026-10-08 to 2026-10-12")
    const isoMatches = text.match(/\b(20\d{2}-\d{2}-\d{2})\b/g);
    let startDate = fallbackDate;
    let endDate = fallbackDate;
    if (isoMatches && isoMatches.length >= 2) {
      startDate = isoMatches[0];
      endDate = isoMatches[1];
    } else if (isoMatches && isoMatches.length === 1) {
      startDate = isoMatches[0];
      endDate = isoMatches[0];
    } else {
      const euMatches = text.match(/\b(\d{1,2})[./](\d{1,2})[./](20\d{2})\b/g);
      if (euMatches && euMatches.length >= 1) {
        const toIso = (s) => {
          const p = s.split(/[./]/);
          return `${p[2]}-${p[1].padStart(2, "0")}-${p[0].padStart(2, "0")}`;
        };
        startDate = toIso(euMatches[0]);
        endDate = euMatches.length >= 2 ? toIso(euMatches[1]) : startDate;
      }
    }

    const label = country === "DK" ? "Jobbreise i Danmark" : "Jobbreise i Norge";
    return { country, startDate, endDate, label };
  }

  function parseMessage(text, attachment, defaultCurrency = "NOK", activeTaxYear = "2026") {
    const safeText = (text || "").trim();
    if (!attachment && safeText) {
      const intent = detectIntent(safeText);
      if (intent.type !== "receipt") {
        return intent;
      }
    }

    const combinedText = `${safeText} ${attachment ? attachment.name.replace(/[-_.]/g, " ") : ""}`.trim();
    const { amount, rawMatch } = extractAmount(safeText || (attachment ? attachment.name : ""));
    const currency = detectCurrency(combinedText, defaultCurrency);
    const category = detectCategory(combinedText);
    const date = extractDate(combinedText);
    const fallbackName = attachment
      ? attachment.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ")
      : "Tax receipt";
    const merchant = cleanMerchant(safeText, rawMatch, fallbackName);

    const taxYearFromDate = date ? date.slice(0, 4) : activeTaxYear;
    const taxYear = ["2024", "2025", "2026"].includes(taxYearFromDate) ? taxYearFromDate : activeTaxYear;
    const suggestedWorkDays = detectTravelSuggestion(combinedText, date, currency, category);

    return {
      type: "receipt",
      needsAmount: amount === null,
      draft: {
        merchant,
        amount: amount !== null ? amount : 0,
        currency,
        category,
        date,
        taxYear,
        status: category === "other" ? "review" : "deductible",
        note: safeText && attachment ? safeText : "",
        suggestedWorkDays,
      },
    };
  }

  function answerTaxQuestion(text, countryDays = {}, activeTaxYear = "2026") {
    const q = (text || "").toLowerCase();
    const sources = [];
    const lines = [];

    const addSkat = () => {
      if (!sources.some((s) => s.url.includes("skat.dk"))) {
        sources.push({ label: "skat.dk", url: "https://skat.dk/en-us/individuals/cross-border-tax-matters" });
      }
    };
    const addSkatteetaten = () => {
      if (!sources.some((s) => s.url.includes("skatteetaten.no"))) {
        sources.push({ label: "skatteetaten.no", url: "https://www.skatteetaten.no/en/person/taxes/" });
      }
    };

    if (/fagforening|union|rubrik\s*50|kontingent/.test(q)) {
      lines.push("<strong>Danmark (skat.dk):</strong> Utenlandsk fagforeningskontingent har tak på <strong>DKK 7 000</strong> (2026). Dansk fagforening føres i <strong>Rubrik 50</strong>.");
      lines.push("<strong>Norge (skatteetaten.no):</strong> Fagforeningsfradrag hadde tak på <strong>NOK 8 250</strong> (2025; sjekk oppdatert sats for 2026 i Skattemeldingen).");
      addSkat();
      addSkatteetaten();
    } else if (/reise|rejse|pendler|kørsel|transport|tog|fly|hotell|hotel|overnat|diett|mat/.test(q)) {
      lines.push("<strong>Danmark (skat.dk):</strong> <em>Rejsefradrag</em> (kost og losji, ikke refundert) har tak på <strong>DKK 34 400</strong> i 2026 (losjisats DKK 268/døgn). <em>Kørselsfradrag</em> gjelder arbeidsreise som ikke dekkes av arbeidsgiver.");
      lines.push("<strong>Norge (skatteetaten.no):</strong> <em>Pendlerfradrag</em> krever overnatting og udekkede kostnader. Daglig reise (<em>reisefradrag</em>) beregnes etter korteste strekning.");
      addSkat();
      addSkatteetaten();
    } else if (/gave|velgørenhed|veldedighet|donasjon|charity/.test(q)) {
      lines.push("<strong>Danmark (skat.dk):</strong> Godkjent <em>velgørenhed</em> gir fradrag opptil <strong>DKK 20 000</strong> (ca. 26 % skatteverdi; krever CPR).");
      lines.push("<strong>Norge (skatteetaten.no):</strong> <em>Gavefradrag</em> krever minst <strong>NOK 500/år</strong> til godkjente organisasjoner (godkjente EØS-organisasjoner føres manuelt).");
      addSkat();
      addSkatteetaten();
    } else if (/hjemmekontor|utstyr|programvare|software|verktøy|minstefradrag|home office/.test(q)) {
      lines.push("<strong>Norge (skatteetaten.no):</strong> Hjemmekontor, utstyr og programvare inngår normalt i standard <em>minstefradrag</em>. Du fører bare faktiske kostnader hvis du har rett til det og de overstiger minstefradraget.");
      lines.push("<strong>Danmark (skat.dk):</strong> Kun udekkede, nødvendige arbeidsutgifter kan vurderes; utgifter som arbeidsgiver refunderer gir ikke fradrag.");
      addSkatteetaten();
      addSkat();
    } else if (/a1|trygd|social security|dobbeltbeskat|04\.012|tastselv|dager|dag|fordeling|70|30/.test(q)) {
      const prefix = `${activeTaxYear}-`;
      let dk = 0;
      let no = 0;
      for (const [iso, code] of Object.entries(countryDays || {})) {
        if (!iso.startsWith(prefix)) continue;
        if (code === "DK") dk++;
        if (code === "NO") no++;
      }
      const total = dk + no;
      if (total > 0) {
        const dkPct = Math.round((dk / total) * 100);
        const noPct = 100 - dkPct;
        lines.push(`<strong>Dine registrerte dager (${activeTaxYear}):</strong> ${dk} dager DK (${dkPct} %) · ${no} dager NO (${noPct} %).`);
      }
      lines.push("<strong>Danmark (skat.dk):</strong> Ikke-dansk inntekt rapporteres i DKK på <strong>Blankett 04.012</strong> i TastSelv. Unntak/nedsettelse for dobbeltbeskatning avhenger av faktiske arbeidsdager i hvert land.");
      lines.push("<strong>Trygd (A1):</strong> For ikke-dansk lovpålagt trygd/social security kreves <strong>A1-skjema</strong>.");
      addSkat();
      addSkatteetaten();
    } else {
      lines.push("<strong>skat.dk (2026):</strong> Blankett 04.012 for utenlandsk inntekt · Fagforening opptil DKK 7 000 (dansk i Rubrik 50) · Rejsefradrag opptil DKK 34 400 · Velgørenhed opptil DKK 20 000 · A1 for utenlandsk trygd.");
      lines.push("<strong>skatteetaten.no:</strong> Fagforeningsfradrag (NOK 8 250 for 2025) · Gavefradrag fra NOK 500/år · Reisefradrag / pendler ved udekkede kostnader · Hjemmekontor/utstyr inngår normalt i minstefradrag.");
      lines.push("Spør meg gjerne konkret om f.eks. <em>fagforening</em>, <em>reise/pendler</em>, <em>hjemmekontor</em>, <em>gavefradrag</em> eller <em>dobbeltbeskatning / A1</em>. Legg inn Gemini API-nøkkel i Innstillinger for dypere personlige svar.");
      addSkat();
      addSkatteetaten();
    }

    return {
      html: lines.join("<br><br>"),
      sources,
    };
  }

  global.MindkeepParser = {
    detectCurrency,
    extractAmount,
    extractDate,
    detectCategory,
    parseMessage,
    answerTaxQuestion,
  };
})(window);
