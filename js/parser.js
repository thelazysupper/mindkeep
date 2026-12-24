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

  function detectIntent(text) {
    const lower = text.toLowerCase().trim();
    const isQuestion =
      lower.endsWith("?") ||
      /^(show|total|totals|summary|overview|how much|what is|what's|list|help|status|export|vis|totaler|oversikt|overblik|hvor mye|hvor meget|hjelp|hjælp|oppsummering)\b/.test(lower);
    if (isQuestion) {
      if (/\b(help|hjelp|hjælp)\b/.test(lower)) return { type: "help" };
      const curMatch = lower.toUpperCase().match(/\b(NOK|DKK|SEK|EUR|USD|GBP)\b/);
      const catId = detectCategory(lower);
      return {
        type: "summary",
        currencyFilter: curMatch ? curMatch[1] : null,
        categoryFilter: catId !== "other" ? catId : null,
      };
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

  global.MindkeepParser = {
    detectCurrency,
    extractAmount,
    extractDate,
    detectCategory,
    parseMessage,
  };
})(window);
