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

  function answerTaxQuestion(text, countryDays = {}, activeTaxYear = "2026", chatRole = "general") {
    const q = (text || "").toLowerCase();
    const sources = [];
    const lines = [];
    const role = chatRole === "skat" || chatRole === "skatteetaten" ? chatRole : "general";
    const showDk = role === "general" || role === "skat";
    const showNo = role === "general" || role === "skatteetaten";

    const addSkat = () => {
      if (showDk && !sources.some((s) => s.url.includes("skat.dk"))) {
        sources.push({ label: "skat.dk", url: "https://skat.dk/en-us/individuals/cross-border-tax-matters" });
      }
    };
    const addSkatteetaten = () => {
      if (showNo && !sources.some((s) => s.url.includes("skatteetaten.no"))) {
        sources.push({ label: "skatteetaten.no", url: "https://www.skatteetaten.no/en/person/taxes/" });
      }
    };

    if (/fagforening|a-kasse|union|rubrik\s*50|kontingent/.test(q)) {
      lines.push(
        role === "skat"
          ? "<strong>Svar som skat.dk — Fagforening og A-kasse:</strong>"
          : role === "skatteetaten"
          ? "<strong>Svar som skatteetaten.no — Fagforeningsfradrag:</strong>"
          : "<strong>Ja, du kan få fradrag for fagforening – i begge land dersom du har skatteplikt der:</strong>"
      );
      if (showDk) {
        lines.push("<strong>Danmark:</strong> Utenlandsk fagforeningskontingent trekkes fra opptil <strong>DKK 7 000</strong> i 2026. Dansk fagforening føres automatisk i <strong>Rubrik 50</strong>. <em>A-kasse</em> er fradragsberettiget ved siden av og inngår ikke i taket på DKK 7 000.");
        addSkat();
      }
      if (showNo) {
        lines.push("<strong>Norge:</strong> Fagforeningsfradrag gis <strong>i tillegg til minstefradraget</strong> (tak <strong>NOK 8 250</strong> for 2025; kontroller oppdatert 2026-sats når Skattemeldingen åpner).");
        addSkatteetaten();
      }
      lines.push("<strong>Slik gjør du det:</strong> Ta vare på årsoppgave/kvittering som viser navn på fagforening, beløp i original valuta og betalingsår. Du får ikke fradrag for kontingent som arbeidsgiver har betalt.");
    } else if (/kørsel|befordring|daglig.*reise|avstand|km/.test(q)) {
      lines.push(
        role === "skat"
          ? "<strong>Svar som skat.dk — Kørselsfradrag (befordringsfradrag):</strong>"
          : role === "skatteetaten"
          ? "<strong>Svar som skatteetaten.no — Reisefradrag:</strong>"
          : "<strong>Fradrag for daglig arbeidsreise (kørselsfradrag / reisefradrag):</strong>"
      );
      if (showDk) {
        lines.push("<strong>Danmark:</strong> Du får <em>kørselsfradrag</em> når daglig tur/retur er over <strong>24 km</strong> (over 12 km hver vei) og arbeidsgiver ikke dekker reisen. Du fører faktisk antall arbeidsdager × km i TastSelv.");
        addSkat();
      }
      if (showNo) {
        lines.push("<strong>Norge:</strong> <em>Reisefradrag</em> gis i tillegg til minstefradraget og beregnes etter <strong>korteste strekning</strong> mellom hjem og fast arbeidssted × antall arbeidsdager × km-sats, minus en årlig egenandel. Bom og ferge kan komme i tillegg hvis de overstiger grensen.");
        addSkatteetaten();
      }
      lines.push("<strong>Viktig:</strong> Hjemmekontordager teller ikke som arbeidsreise. Bruk fanen <strong>Dager</strong> her i Mindkeep for å dokumentere faktiske arbeidsdager.");
    } else if (/reise|rejse|pendler|transport|tog|fly|hotell|hotel|overnat|diett|mat/.test(q)) {
      lines.push(
        role === "skat"
          ? "<strong>Svar som skat.dk — Rejsefradrag (kost og logi):</strong>"
          : role === "skatteetaten"
          ? "<strong>Svar som skatteetaten.no — Pendlerfradrag:</strong>"
          : "<strong>Slik fungerer reise- og pendlerfradrag:</strong>"
      );
      if (showDk) {
        lines.push("<strong>Danmark:</strong> <em>Rejsefradrag</em> (kost og losji) krever et midlertidig arbeidssted der du ikke kan overnatte hjemme, og at du betaler utgiftene selv. Samlet tak i 2026 er <strong>DKK 34 400</strong>, med standardsats for losji på <strong>DKK 268/døgn</strong>.");
        addSkat();
      }
      if (showNo) {
        lines.push("<strong>Norge:</strong> <em>Pendlerfradrag</em> krever at du <strong>overnatter borte fra hjemmet</strong> på grunn av arbeid og har udekkede merkostnader til kost, losji eller besøksreiser. Dagsreiser uten overnatting gir normalt ikke ekstra kostfradrag.");
        addSkatteetaten();
      }
      lines.push("<strong>Dokumentasjon:</strong> Ta vare på billetter/hotellfaktura med dato, sted og beløp, og legg inn reisedagene i fanen <strong>Dager</strong>. Utgifter refundert av arbeidsgiver gir aldri fradrag.");
    } else if (/gave|velgørenhed|veldedighet|donasjon|charity/.test(q)) {
      lines.push(
        role === "skat"
          ? "<strong>Svar som skat.dk — Velgørenhed:</strong>"
          : role === "skatteetaten"
          ? "<strong>Svar som skatteetaten.no — Gavefradrag:</strong>"
          : "<strong>Slik får du fradrag for gaver til veldedighet:</strong>"
      );
      if (showDk) {
        lines.push("<strong>Danmark:</strong> Opptil <strong>DKK 20 000</strong> i 2026 (skatteverdi ca. 26 %). Organisasjonen må være godkjent og ha ditt <strong>CPR-nummer</strong> for automatisk innrapportering.");
        addSkat();
      }
      if (showNo) {
        lines.push("<strong>Norge:</strong> Minimum <strong>NOK 500 per år</strong> til godkjente organisasjoner, og fradraget kommer <strong>i tillegg til minstefradraget</strong>. Gaver til godkjente EØS-organisasjoner må normalt føres manuelt i Skattemeldingen.");
        addSkatteetaten();
      }
      lines.push("<strong>Slik gjør du det:</strong> Lagre kvittering eller årsoppgave med organisasjonens navn, dato og beløp for å dokumentere manuell føring.");
    } else if (/hjemmekontor|utstyr|programvare|software|verktøy|pc|laptop|telefon|internett|minstefradrag|home office/.test(q)) {
      lines.push(
        role === "skat"
          ? "<strong>Svar som skat.dk — Hjemmekontor og udstyr:</strong>"
          : role === "skatteetaten"
          ? "<strong>Svar som skatteetaten.no — Hjemmekontor og minstefradrag:</strong>"
          : "<strong>Kort svar: Som vanlig ansatt får du som regel IKKE ekstra fradrag for hjemmekontor, PC eller programvare.</strong>"
      );
      if (showNo) {
        lines.push("<strong>Norge:</strong> Slike utgifter er allerede dekket av det automatiske <em>minstefradraget</em> i lønnen. Du kan bare kreve faktiske kostnader hvis du har rett til fradraget <strong>og</strong> de samlede arbeidsutgiftene overstiger hele minstefradraget – noe som er sjeldent for lønnstakere.");
        addSkatteetaten();
      }
      if (showDk) {
        lines.push("<strong>Danmark:</strong> For lønnstakere er hjemmekontor og utstyr normalt ikke fradragsberettiget med mindre utgiften er strengt nødvendig for å tjene inntekten, ikke dekket av arbeidsgiver, og overstiger årlig minstegrense for <em>lønmodtagerudgifter</em>.");
        addSkat();
      }
      lines.push("<strong>Hva du bør gjøre:</strong> Be heller arbeidsgiver dekke utstyret direkte (eller refundere det mot kvittering), og lagre likevel fakturaene i Mindkeep hvis du vil dokumentere kostnadene.");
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
        lines.push(`<strong>Din registrerte fordeling i ${activeTaxYear}:</strong> ${dk} dager DK (${dkPct} %) og ${no} dager NO (${noPct} %).`);
      }
      if (showDk) {
        lines.push("<strong>Danmark (skat.dk):</strong> Bor du i Danmark og jobber for norsk arbeidsgiver, skal du rapportere hele inntekten i DKK på <strong>Blankett 04.012</strong> i TastSelv. Fordelingen av <strong>faktiske arbeidsdager</strong> mellom Danmark og Norge avgjør hvor stor del som beskattes i hvert land og hvor mye kredit/nedsettelse du får.");
        addSkat();
      }
      if (showNo) {
        lines.push("<strong>Norge (skatteetaten.no):</strong> Arbeidsdager utført fysisk i Norge danner grunnlaget for norsk skatteplikt og forskuddstrekk. Ta vare på lønnsslipper og dokumentert arbeidsdagslogg for eventuell kredit eller nedsettelse.");
        addSkatteetaten();
      }
      lines.push("<strong>Trygd og A1-skjema:</strong> Når du arbeider i to EØS-land, må du ha et <strong>A1-skjema</strong> for å avklare hvilket lands trygdeavgift du tilhører (som hovedregel bostedslandet dersom minst 25 % av arbeidet utføres der).");
    } else if (/kvittering|dokumentasjon|lagre|bevis|mva|moms|år/.test(q)) {
      lines.push("<strong>Dette må stå på en gyldig skattekvittering:</strong> Dato, selgers navn, hva kjøpet gjelder (formål), sluttbeløp inkl. MVA/moms og valuta.");
      lines.push("<strong>Oppbevaring:</strong> Ta vare på originalbilag (PDF eller tydelig bilde) i minst <strong>5 år</strong> etter inntektsåret i tilfelle kontroll.");
      addSkat();
      addSkatteetaten();
    } else {
      if (role === "skat") {
        lines.push("<strong>skat.dk (2026) — De viktigste fradragene i Danmark:</strong>");
        lines.push("• Fagforening (utenlandsk): opptil <strong>DKK 7 000</strong> (dansk i Rubrik 50)\n• A-kasse: fradrag uten taket på DKK 7 000\n• Rejsefradrag: opptil <strong>DKK 34 400</strong> (losjisats DKK 268/døgn)\n• Kørselsfradrag: ved over 24 km daglig tur/retur\n• Velgørenhed: opptil <strong>DKK 20 000</strong> (ca. 26 % skatteverdi)\n• Utenlandsk lønn: føres i DKK på <strong>Blankett 04.012</strong>");
        addSkat();
      } else if (role === "skatteetaten") {
        lines.push("<strong>skatteetaten.no — De viktigste fradragene i Norge:</strong>");
        lines.push("• Fagforeningsfradrag: i tillegg til minstefradrag (NOK 8 250 for 2025)\n• Gavefradrag: fra <strong>NOK 500/år</strong> til godkjente organisasjoner\n• Reisefradrag: korteste vei × arbeidsdager − egenandel\n• Pendlerfradrag: ved overnatting borte og udekkede kostnader\n• Hjemmekontor / utstyr: normalt dekket av minstefradraget");
        addSkatteetaten();
      } else {
        lines.push("<strong>De viktigste fradragene som faktisk gir penger tilbake:</strong>");
        lines.push("<strong>Danmark (2026):</strong> Fagforening (utenlandsk) opptil <strong>DKK 7 000</strong> · A-kasse (uten tak) · Rejsefradrag opptil <strong>DKK 34 400</strong> (losjisats DKK 268/døgn) · Kørselsfradrag ved over 24 km tur/retur · Velgørenhed opptil <strong>DKK 20 000</strong> (ca. 26 % verdi).");
        lines.push("<strong>Norge:</strong> Fagforeningsfradrag (NOK 8 250 for 2025) · Gavefradrag fra NOK 500/år · Reisefradrag/pendler ved udekkede kostnader. Alt dette kommer <strong>i tillegg til minstefradraget</strong>, mens hjemmekontor og vanlig utstyr normalt allerede inngår i minstefradraget.");
        addSkat();
        addSkatteetaten();
      }
      lines.push("Still gjerne et konkret spørsmål om <em>fagforening / a-kasse</em>, <em>kørselsfradrag</em>, <em>pendler / reise</em>, <em>hjemmekontor / utstyr</em>, <em>gavefradrag</em> eller <em>dobbeltbeskatning / A1</em>.");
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
