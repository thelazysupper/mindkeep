/* ==========================================================================
   Mindkeep — Gemini Interactions API Client
   Uses the GA v1 Interactions API with gemini-4-hydrogen (default) or
   gemini-3.5-flash-lite to automatically read receipt images and PDFs
   and answer personal tax questions with strictly divided currencies.
   ========================================================================== */

(function (global) {
  const INTERACTIONS_ENDPOINT = "https://generativelanguage.googleapis.com/v1/interactions";
  const DEFAULT_MODEL = "gemini-4-hydrogen";
  const ALLOWED_MODELS = ["gemini-4-hydrogen", "gemini-3.5-flash-lite"];
  const ALLOWED_CURRENCIES = ["NOK", "DKK", "EUR", "SEK", "USD", "GBP"];
  const ALLOWED_STATUSES = ["deductible", "review", "personal"];

  function buildReceiptSchema(categories) {
    return {
      type: "object",
      properties: {
        intent: {
          type: "string",
          enum: ["receipt", "answer"],
          description:
            "Use 'receipt' when the user uploaded a receipt/invoice/document or is logging a new expense. Use 'answer' for questions, summaries, or general tax chat.",
        },
        reply: {
          type: "string",
          description:
            "Concise, helpful reply shown to the user in chat. Never combine different currencies into a single sum; always keep NOK, DKK, EUR, etc. separated.",
        },
        receipts: {
          type: "array",
          description:
            "Extracted receipt(s) when intent is 'receipt'. Usually 1 item per uploaded document/image. Return empty array when intent is 'answer'.",
          items: {
            type: "object",
            properties: {
              merchant: { type: "string", description: "Merchant, vendor, or concise expense description." },
              amount: { type: "number", description: "Final total amount paid (including VAT/MVA). Use 0 if unreadable." },
              currency: { type: "string", enum: ALLOWED_CURRENCIES },
              category: { type: "string", enum: categories.map((c) => c.id) },
              date: { type: "string", description: "ISO date YYYY-MM-DD from the document. Fallback to today if absent." },
              taxYear: { type: "string", description: "4-digit tax year (e.g. '2026')." },
              status: { type: "string", enum: ALLOWED_STATUSES },
              note: { type: "string", description: "Short summary of line items, invoice number, VAT/MVA, or business purpose." },
              suggestedWorkDays: {
                type: "object",
                description:
                  "Include ONLY when the document is a travel/accommodation booking (flight, train, hotel, ferry, conference) with clear date(s) and destination country.",
                properties: {
                  country: { type: "string", enum: ["DK", "NO", "OTHER"] },
                  startDate: { type: "string", description: "Trip start date YYYY-MM-DD." },
                  endDate: { type: "string", description: "Trip end date YYYY-MM-DD (same as startDate for 1-day travel)." },
                  label: { type: "string", description: "Short label e.g. 'Work trip to Oslo'." },
                },
                required: ["country", "startDate", "endDate", "label"],
              },
            },
            required: ["merchant", "amount", "currency", "category", "date", "taxYear", "status", "note"],
          },
        },
      },
      required: ["intent", "reply", "receipts"],
    };
  }

  // Background tax law memory sent to Gemini on every call (never shown as static rule walls)
  const NORDIC_TAX_LAW_MEMORY = [
    "Official Nordic tax law memory (use actively to give REAL, concrete answers — never just tell the user to 'check skat.dk' or 'check skatteetaten.no'):",
    "- Denmark (skat.dk, TastSelv / Blankett 04.012, 2026):",
    "  * Fagforening (kontingent): Foreign trade union dues deductible up to DKK 7,000 (2026). Danish union dues go automatically in Rubrik 50. A-kasse is deductible separately without the DKK 7,000 union cap.",
    "  * Rejsefradrag (kost og logi): Applies to temporary workplaces where the employee cannot reasonably sleep at home and pays unreimbursed costs. 2026 cap DKK 34,400 combined; standard accommodation rate DKK 268/day.",
    "  * Kørselsfradrag (befordringsfradrag): Applies when daily round-trip commute exceeds 24 km (> 12 km each way) and is unreimbursed. Calculate eligible km × actual workdays.",
    "  * Velgørenhed (gaver): Up to DKK 20,000 (2026) to approved organizations (~26% tax value; requires CPR).",
    "  * Hjemmekontor / udstyr / software (salaried): Usually NOT separately deductible in DK unless strictly required for earning the income, unreimbursed, and above the annual lønmodtagerudgifter threshold.",
    "  * Cross-border / Blankett 04.012: If tax resident in DK with non-Danish employer, report worldwide income in DKK on Blankett 04.012. Double-tax relief depends on actual days worked in each country (keep a day log!).",
    "  * A1-skjema: Required to document which country's social security applies when working in both DK and NO (commonly tied to ≥ 25% work in residence country under EEA rules).",
    "- Norway (skatteetaten.no, Skattemeldingen):",
    "  * Minstefradrag: Automatic standard deduction on salary income (covers ordinary work expenses like home office, laptop, phone, tools, and day-trip meals). Only claim actual costs instead if you qualify and total costs exceed minstefradraget.",
    "  * Fagforeningsfradrag: Separate deduction ON TOP of minstefradrag (NOK 8,250 for 2025; mention to confirm the updated 2026 figure in Skattemeldingen).",
    "  * Gavefradrag: Separate deduction ON TOP of minstefradrag for gifts ≥ NOK 500/yr to approved organizations (EEA-approved orgs entered manually).",
    "  * Reisefradrag (daglig arbeidsreise): Separate deduction ON TOP of minstefradrag based on shortest distance home–work × actual workdays × km rate, minus the annual floor (egenandel). Tolls/ferries apply if they exceed the threshold.",
    "  * Pendlerfradrag: Requires overnight stays away from home for work AND unreimbursed extra costs (kost, losji, besøksreiser). Employer-reimbursed expenses are never deductible.",
    "  * Hjemmekontor: Normally covered by minstefradrag for salaried employees. Only separately deductible in special cases (dedicated room used exclusively as office, unreimbursed, exceeding minstefradrag).",
    "  * Documentation: Keep itemized receipts (date, merchant, amount, currency, VAT/MVA, business purpose) for 5 years.",
    "- Always keep currencies strictly separated (NOK / DKK / EUR / SEK / USD / GBP). Never sum different currencies together.",
  ].join("\n");

  function buildSystemInstruction(context) {
    const { categories, activeTaxYear, defaultCurrency, today, summaryText, taxRule, daysSummary } = context;
    const catList = categories.map((c) => `- ${c.id}: ${c.name}`).join("\n");
    const ruleBlock = taxRule
      ? ["", "User's personal tax setup (remember and apply on every receipt and answer):", taxRule, ""].join("\n")
      : "";
    const daysBlock = daysSummary
      ? ["", `Logged workdays in ${activeTaxYear}: ${daysSummary}`, ""].join("\n")
      : "";
    return [
      "You are Mindkeep, a knowledgeable, practical personal tax documentation assistant for Norway and Denmark.",
      "Your job is to automatically read uploaded receipt images and PDF invoices, extract accurate expense data, and give CONCRETE, helpful answers to tax questions.",
      "",
      `Today's date: ${today}`,
      `Active tax year: ${activeTaxYear}`,
      `Default currency (only when document/text has no currency): ${defaultCurrency}`,
      "",
      NORDIC_TAX_LAW_MEMORY,
      ruleBlock,
      daysBlock,
      "Rules:",
      "- Extract the FINAL TOTAL paid (including VAT/MVA if shown). Look closely at Norwegian (kr / NOK / MVA), Danish (kr / DKK / moms), Swedish (SEK), EUR (€), USD ($), and GBP (£) receipts.",
      "- NEVER combine or convert different currencies together (e.g. always report NOK, DKK, and EUR separately).",
      "- Choose the single best category ID from the list below:",
      catList,
      "- Mark status as 'deductible' for clearly work/tax-relevant expenses (home office, software, work travel, commute, union dues, charity, work equipment), 'review' if ambiguous or missing an amount, and 'personal' if clearly non-deductible.",
      "- When the user asks a question about tax rules, deductions, caps, cross-border work, documentation, or forms: ALWAYS use intent 'answer' and return empty receipts [].",
      "- Answer directly and thoroughly! Give the actual rule, concrete numbers/caps, conditions (e.g. unreimbursed, > 24 km, overnight stay, minstefradrag), what to do in practice (which form/box to use, e.g. Blankett 04.012, Rubrik 50, Skattemeldingen), and what documentation to save.",
      "- NEVER give a lazy reply that just says 'check skat.dk' or 'see skatteetaten.no' instead of answering. Only cite skat.dk / skatteetaten.no briefly as the basis for the rule (source buttons are already shown automatically under your message).",
      "- Personalize the answer to the user's logged receipts, logged DK/NO workdays, and personal tax rule whenever relevant.",
      "- Always respond in Norwegian Bokmål (or Danish if the user writes in Danish). Use clear, natural paragraphs or short bullet points. Do not use emojis.",
      "",
      "Current user vault snapshot (strictly divided by currency):",
      summaryText || "No receipts logged yet.",
      "",
      "Respond strictly with valid JSON matching the requested schema.",
    ].join("\n");
  }

  function extractOutputText(interaction) {
    if (!interaction) return "";
    if (typeof interaction.output_text === "string" && interaction.output_text.trim()) {
      return interaction.output_text;
    }
    const steps = Array.isArray(interaction.steps) ? interaction.steps : [];
    const chunks = [];
    for (let i = steps.length - 1; i >= 0; i--) {
      const step = steps[i];
      if (step && step.type === "model_output" && Array.isArray(step.content)) {
        for (const part of step.content) {
          if (part && part.type === "text" && typeof part.text === "string") {
            chunks.push(part.text);
          }
        }
        if (chunks.length) break;
      }
    }
    return chunks.join("").trim();
  }

  function parseJsonSafely(rawText) {
    if (!rawText) throw new Error("Gemini returned an empty response.");
    const trimmed = rawText.trim();
    try {
      return JSON.parse(trimmed);
    } catch {
      const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
      if (fenced) return JSON.parse(fenced[1].trim());
      const start = trimmed.indexOf("{");
      const end = trimmed.lastIndexOf("}");
      if (start !== -1 && end > start) {
        return JSON.parse(trimmed.slice(start, end + 1));
      }
      throw new Error("Could not parse structured JSON from Gemini.");
    }
  }

  function normalizeReceipt(raw, context) {
    const validCatIds = new Set(context.categories.map((c) => c.id));
    const amountNum = Number(raw?.amount);
    const currency = String(raw?.currency || context.defaultCurrency || "NOK").toUpperCase();
    const date = /^\d{4}-\d{2}-\d{2}$/.test(String(raw?.date || "")) ? String(raw.date) : context.today;
    const rawYear = String(raw?.taxYear || date.slice(0, 4));
    const taxYear = ["2024", "2025", "2026"].includes(rawYear) ? rawYear : context.activeTaxYear;
    const status = ALLOWED_STATUSES.includes(raw?.status) ? raw.status : "review";

    const swd = raw?.suggestedWorkDays;
    let suggestedWorkDays = null;
    if (
      swd &&
      ["DK", "NO", "OTHER"].includes(String(swd.country || "").toUpperCase()) &&
      /^\d{4}-\d{2}-\d{2}$/.test(String(swd.startDate || ""))
    ) {
      const startDate = String(swd.startDate);
      const endDate = /^\d{4}-\d{2}-\d{2}$/.test(String(swd.endDate || "")) ? String(swd.endDate) : startDate;
      suggestedWorkDays = {
        country: String(swd.country).toUpperCase(),
        startDate,
        endDate,
        label: String(swd.label || "Work travel").trim().slice(0, 60),
      };
    }

    return {
      merchant: String(raw?.merchant || "Uploaded receipt").trim() || "Uploaded receipt",
      amount: Number.isFinite(amountNum) && amountNum > 0 ? Math.round(amountNum * 100) / 100 : 0,
      currency: ALLOWED_CURRENCIES.includes(currency) ? currency : context.defaultCurrency || "NOK",
      category: validCatIds.has(raw?.category) ? raw.category : "other",
      date,
      taxYear,
      status: Number.isFinite(amountNum) && amountNum > 0 ? status : "review",
      note: String(raw?.note || "").trim(),
      parsedBy: "gemini",
      suggestedWorkDays,
    };
  }

  function buildVaultSummaryText(receipts, dataHelper) {
    if (!receipts.length) return "No receipts stored yet.";
    const years = Array.from(new Set(receipts.map((r) => r.taxYear))).sort().reverse();
    const lines = [];
    for (const year of years) {
      const yrItems = receipts.filter((r) => r.taxYear === year);
      const groups = dataHelper.groupByCurrency(yrItems);
      lines.push(`Tax year ${year} (${yrItems.length} documents):`);
      for (const g of groups) {
        const cats = g.categories
          .map((c) => `${c.category.name}: ${dataHelper.formatMoney(c.total, g.currency)} (${c.items.length})`)
          .join(", ");
        lines.push(
          `  - ${g.currency} total: ${dataHelper.formatMoney(g.total, g.currency)} (deductible: ${dataHelper.formatMoney(
            g.deductibleTotal,
            g.currency
          )}) [${cats}]`
        );
      }
    }
    return lines.join("\n");
  }

  async function callWithFallback({ apiKey, chosenModel, systemInstruction, input, schema }) {
    const fallbackOrder = [chosenModel, "gemini-3.5-flash-lite", "gemini-3.1-flash-lite"].filter(
      (m, i, arr) => arr.indexOf(m) === i
    );

    let data = null;
    let usedModel = chosenModel;
    let lastError = null;

    for (const candidateModel of fallbackOrder) {
      const body = {
        model: candidateModel,
        store: false,
        system_instruction: systemInstruction,
        input,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema,
        },
      };

      const res = await fetch(INTERACTIONS_ENDPOINT, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey.trim(),
        },
        body: JSON.stringify(body),
      });

      const json = await res.json().catch(() => null);
      if (res.ok) {
        data = json;
        usedModel = candidateModel;
        lastError = null;
        break;
      }

      const apiMsg = json?.error?.message || `Gemini API error (${res.status})`;
      lastError = new Error(apiMsg);
      const isTransient =
        res.status === 429 ||
        res.status === 503 ||
        res.status === 500 ||
        /high demand|temporarily unavailable|overloaded|try again/i.test(apiMsg);
      if (!isTransient) {
        throw lastError;
      }
    }

    if (!data) {
      throw lastError || new Error("Gemini API is temporarily unavailable.");
    }

    return { data, usedModel };
  }

  function buildPersonalizeSchema() {
    const itemSchema = {
      type: "object",
      properties: {
        title: { type: "string", description: "Short deduction/report item title." },
        where: { type: "string", description: "Official form, box, or section name (e.g. Form 04.012, Skattemeldingen)." },
        detail: { type: "string", description: "Concise actionable guidance grounded in skat.dk or skatteetaten.no rules." },
      },
      required: ["title", "where", "detail"],
    };

    return {
      type: "object",
      properties: {
        reply: { type: "string", description: "Concise, helpful overview of how to report income and deductions to save tax." },
        ruleSummary: { type: "string", description: "Short label (under 65 chars), e.g. 'Resident DK (70%) · NO employer (30%)'." },
        savedRuleText: { type: "string", description: "Clear 1-3 sentence tax rule to guide future receipt classification." },
        dkReportItems: { type: "array", items: itemSchema, description: "Actionable items for skat.dk (Denmark)." },
        noReportItems: { type: "array", items: itemSchema, description: "Actionable items for skatteetaten.no (Norway)." },
      },
      required: ["reply", "ruleSummary", "savedRuleText", "dkReportItems", "noReportItems"],
    };
  }

  function buildLocalTaxPlan(goalText) {
    const text = (goalText || "").trim();
    const mentionsDk = /denmark|dk|danish|dansk|skat/i.test(text);
    const mentionsNo = /norway|no|norwegian|norsk|skatteetaten/i.test(text);
    const pctMatch = text.match(/(\d{1,2})\s*%\s*(?:in\s*)?(?:denmark|dk)/i);
    const noPctMatch = text.match(/(\d{1,2})\s*%\s*(?:in\s*)?(?:norway|no)/i);
    const dkPct = pctMatch ? `${pctMatch[1]}%` : mentionsDk && mentionsNo ? "70%" : "—";
    const noPct = noPctMatch ? `${noPctMatch[1]}%` : mentionsDk && mentionsNo ? "30%" : "—";

    const ruleSummary =
      mentionsDk && mentionsNo
        ? `DK resident (${dkPct}) · NO employer (${noPct})`
        : text.length > 58
        ? text.slice(0, 55) + "…"
        : text || "Personal cross-border tax rule";

    return {
      reply:
        "Rule saved. Keep NOK and DKK receipts separate, track workdays in each country, and claim eligible deductions under the Nordic double-taxation treaty on both skat.dk and skatteetaten.no. Always verify final boxes before filing.",
      ruleSummary,
      savedRuleText: text,
      dkReportItems: [
        {
          title: "Non-Danish salary & tax credit",
          where: "skat.dk · Form 04.012",
          detail: "Declare salary from your Norwegian employer and request double-tax relief based on actual days worked in Norway vs Denmark.",
        },
        {
          title: "Foreign trade union dues",
          where: "skat.dk · 04.012 / Box 50",
          detail: "Foreign union membership fees are deductible up to DKK 7,000 in 2026 (Danish union dues in Box 50).",
        },
        {
          title: "Work travel & accommodation",
          where: "skat.dk · Travel deduction",
          detail: "Unreimbursed work travel food/accommodation can be claimed up to DKK 34,400 in 2026 (DKK 268/day accommodation rate). Keep Form A1 for social security.",
        },
        {
          title: "Charity donations",
          where: "skat.dk · Approved orgs",
          detail: "Donations to Skattestyrelsen-approved charities up to DKK 20,000 in 2026 (~26% tax value; requires CPR registration).",
        },
      ],
      noReportItems: [
        {
          title: "Union dues (Fagforeningsfradrag)",
          where: "skatteetaten.no · Skattemeldingen",
          detail: "Deduct eligible union dues (up to NOK 8,250 for 2025; verify updated 2026 cap on skatteetaten.no).",
        },
        {
          title: "Commute & cross-border travel",
          where: "skatteetaten.no · Reisefradrag / Pendler",
          detail: "Keep receipts and calendar logs for travel to Norway and overnight stays required by your job (only unreimbursed costs).",
        },
        {
          title: "Standard vs actual work expenses",
          where: "skatteetaten.no · Minstefradrag",
          detail: "Home office, tools, and day-trip meals are typically covered by the standard Minstefradrag — keep receipts to compare if actual costs exceed it.",
        },
        {
          title: "Approved donations",
          where: "skatteetaten.no · Gavefradrag",
          detail: "Cash gifts of at least NOK 500 per year to approved organizations (including approved EEA orgs, entered manually if foreign).",
        },
      ],
    };
  }

  async function analyze({ apiKey, model, text, attachments, context }) {
    if (!apiKey || !apiKey.trim()) {
      throw new Error("Missing Gemini API key.");
    }
    const chosenModel = ALLOWED_MODELS.includes(model) ? model : DEFAULT_MODEL;
    const input = [];

    for (const att of attachments || []) {
      const base64 = att.rawBase64 || (att.dataUrl ? att.dataUrl.split(",")[1] : "");
      if (!base64) continue;
      if (att.type && att.type.startsWith("image/")) {
        input.push({
          type: "image",
          mime_type: att.type,
          data: base64,
        });
      } else if (att.type === "application/pdf" || /\.pdf$/i.test(att.name || "")) {
        input.push({
          type: "document",
          mime_type: "application/pdf",
          data: base64,
        });
      }
    }

    const promptText =
      (text || "").trim() ||
      (attachments?.length
        ? `Please read ${attachments.length === 1 ? "this document/receipt" : "these documents/receipts"} automatically and extract the merchant, final total amount, currency, tax category, date, tax year, deductible status, and a brief note.`
        : "");

    input.push({ type: "text", text: promptText });

    const { data, usedModel } = await callWithFallback({
      apiKey,
      chosenModel,
      systemInstruction: buildSystemInstruction(context),
      input,
      schema: buildReceiptSchema(context.categories),
    });

    const rawText = extractOutputText(data);
    const parsed = parseJsonSafely(rawText);

    const receipts = Array.isArray(parsed.receipts)
      ? parsed.receipts.map((item) => normalizeReceipt(item, context))
      : [];

    return {
      intent: parsed.intent === "receipt" || receipts.length > 0 ? "receipt" : "answer",
      reply: String(parsed.reply || "").trim() || (receipts.length ? "Extracted receipt details:" : "Done."),
      receipts,
      model: usedModel,
    };
  }

  async function personalize({ apiKey, model, goalText, receipts, dataHelper, activeTaxYear }) {
    if (!apiKey || !apiKey.trim()) {
      return buildLocalTaxPlan(goalText);
    }
    const chosenModel = ALLOWED_MODELS.includes(model) ? model : DEFAULT_MODEL;
    const summaryText = buildVaultSummaryText(receipts || [], dataHelper);

    const systemInstruction = [
      "You are Mindkeep's personal Nordic tax planning assistant.",
      "Based on the user's personal living/work goal and their tracked receipts (strictly divided by currency), create a clear, practical tax reporting rule and actionable deduction checklist referencing official skat.dk (Denmark) and skatteetaten.no (Norway) guidance.",
      "Known verified 2026 skat.dk thresholds: foreign union dues cap DKK 7,000 (Form 04.012); travel deduction (food/accommodation) cap DKK 34,400 (DKK 268/day accommodation rate); charity cap DKK 20,000; Form A1 needed for foreign social security contributions.",
      "Known skatteetaten.no guidance: union dues (fagforeningsfradrag), charity min NOK 500/yr to approved orgs (EEA orgs entered manually), commuter/pendler deductions require overnight stays & unreimbursed costs, home office & tools usually fall under minstefradrag.",
      "Do NOT give definitive legal advice; keep reminders concise and tell the user to verify final amounts on skat.dk / skatteetaten.no. Do NOT combine NOK and DKK. Do NOT use emojis.",
      "",
      `Active tax year: ${activeTaxYear}`,
      "User's current receipts (divided by currency):",
      summaryText,
    ].join("\n");

    const { data } = await callWithFallback({
      apiKey,
      chosenModel,
      systemInstruction,
      input: [{ type: "text", text: `User's tax situation and goal:\n${goalText}` }],
      schema: buildPersonalizeSchema(),
    });

    const parsed = parseJsonSafely(extractOutputText(data));
    return {
      reply: String(parsed.reply || "").trim() || "Your personalized tax rule is saved.",
      ruleSummary: String(parsed.ruleSummary || "Custom tax rule").trim().slice(0, 80),
      savedRuleText: String(parsed.savedRuleText || goalText).trim(),
      dkReportItems: Array.isArray(parsed.dkReportItems) ? parsed.dkReportItems.slice(0, 6) : [],
      noReportItems: Array.isArray(parsed.noReportItems) ? parsed.noReportItems.slice(0, 6) : [],
    };
  }

  function buildDaysSummaryText(countryDays, activeTaxYear) {
    const prefix = `${activeTaxYear}-`;
    let dk = 0;
    let no = 0;
    let other = 0;
    for (const [iso, code] of Object.entries(countryDays || {})) {
      if (!iso.startsWith(prefix)) continue;
      if (code === "DK") dk++;
      else if (code === "NO") no++;
      else if (code === "OTHER") other++;
    }
    const total = dk + no + other;
    if (!total) return "Ingen dager registrert ennå.";
    const dkPct = Math.round((dk / total) * 100);
    const noPct = Math.round((no / total) * 100);
    const otherPct = Math.max(0, 100 - dkPct - noPct);
    return `${total} totalt (${dk} DK / ${dkPct}%, ${no} NO / ${noPct}%${other ? `, ${other} Annet / ${otherPct}%` : ""})`;
  }

  /**
   * Generates short, concrete, copy-ready lines for what to write in
   * skat.dk and skatteetaten.no based ONLY on actual logged receipts & days.
   */
  function buildLocalTaxReport({ receipts, countryDays, activeTaxYear, taxProfile, dataHelper }) {
    const yearReceipts = (receipts || []).filter((r) => r.taxYear === activeTaxYear && r.status === "deductible");
    const sumBy = (currency, categories) =>
      yearReceipts
        .filter((r) => r.currency === currency && categories.includes(r.category))
        .reduce((acc, r) => acc + (Number(r.amount) || 0), 0);

    const prefix = `${activeTaxYear}-`;
    let dkDays = 0;
    let noDays = 0;
    let otherDays = 0;
    for (const [iso, code] of Object.entries(countryDays || {})) {
      if (!iso.startsWith(prefix)) continue;
      if (code === "DK") dkDays++;
      else if (code === "NO") noDays++;
      else if (code === "OTHER") otherDays++;
    }
    const totalDays = dkDays + noDays + otherDays;
    const dkPct = totalDays ? Math.round((dkDays / totalDays) * 100) : 0;
    const noPct = totalDays ? Math.round((noDays / totalDays) * 100) : 0;

    const dkEntries = [];
    const noEntries = [];

    if (totalDays > 0) {
      dkEntries.push({
        label: "Fordeling arbeidsdager",
        field: "Blankett 04.012",
        value: `${dkDays} dager DK (${dkPct}%) / ${noDays} dager NO (${noPct}%)`,
      });
      noEntries.push({
        label: "Dager i Norge",
        field: "Skattemeldingen",
        value: `${noDays} dager (${noPct}% av ${totalDays} registrerte)`,
      });
    }

    // Denmark (DKK actual receipts)
    const dkkUnion = sumBy("DKK", ["union"]);
    if (dkkUnion > 0) {
      const capped = Math.min(dkkUnion, 7000);
      dkEntries.push({
        label: "Fagforeningskontingent",
        field: "Rubrik 50 / 04.012",
        value: dataHelper.formatMoney(capped, "DKK"),
      });
    }
    const dkkTravel = sumBy("DKK", ["travel", "commute"]);
    if (dkkTravel > 0) {
      const capped = Math.min(dkkTravel, 34400);
      dkEntries.push({
        label: "Rejsefradrag",
        field: "skat.dk · Rejse",
        value: dataHelper.formatMoney(capped, "DKK"),
      });
    }
    const dkkCharity = sumBy("DKK", ["charity"]);
    if (dkkCharity > 0) {
      const capped = Math.min(dkkCharity, 20000);
      dkEntries.push({
        label: "Velgørenhed",
        field: "Godkendte foreninger",
        value: dataHelper.formatMoney(capped, "DKK"),
      });
    }
    const dkkWorkOther = sumBy("DKK", ["education", "software", "equipment", "home-office"]);
    if (dkkWorkOther > 0) {
      dkEntries.push({
        label: "Arbejdsudgifter (tjek)",
        field: "Dokumentation",
        value: dataHelper.formatMoney(dkkWorkOther, "DKK"),
      });
    }

    // Norway (NOK actual receipts)
    const nokUnion = sumBy("NOK", ["union"]);
    if (nokUnion > 0) {
      noEntries.push({
        label: "Fagforeningsfradrag",
        field: "Skattemeldingen",
        value: dataHelper.formatMoney(Math.min(nokUnion, 8250), "NOK"),
      });
    }
    const nokTravel = sumBy("NOK", ["travel", "commute"]);
    if (nokTravel > 0) {
      noEntries.push({
        label: "Reisefradrag / Pendler",
        field: "Skattemeldingen",
        value: dataHelper.formatMoney(nokTravel, "NOK"),
      });
    }
    const nokCharity = sumBy("NOK", ["charity"]);
    if (nokCharity >= 500) {
      noEntries.push({
        label: "Gavefradrag",
        field: "Godkjente org.",
        value: dataHelper.formatMoney(Math.min(nokCharity, 25000), "NOK"),
      });
    }
    const nokMinste = sumBy("NOK", ["home-office", "equipment", "software", "education"]);
    if (nokMinste > 0) {
      noEntries.push({
        label: "Hold vs. minstefradrag",
        field: "Faktiske kostnader",
        value: dataHelper.formatMoney(nokMinste, "NOK"),
      });
    }

    // Separate EUR note if present (never converted!)
    const eurTotal = sumBy("EUR", ["home-office", "equipment", "software", "education", "travel", "commute", "union", "charity", "health", "other"]);
    const otherCurrencyNote =
      eurTotal > 0 ? `Også registrert: ${dataHelper.formatMoney(eurTotal, "EUR")} fradragsberettiget (holdes adskilt fra NOK/DKK).` : "";

    return {
      headline: taxProfile?.ruleSummary || (totalDays ? `${dkPct}% DK · ${noPct}% NO` : `Rapport ${activeTaxYear}`),
      dkEntries,
      noEntries,
      otherCurrencyNote,
      updatedAt: Date.now(),
      source: "local",
    };
  }

  function buildTaxReportSchema() {
    const entrySchema = {
      type: "object",
      properties: {
        label: { type: "string", description: "Short entry name (2-4 words)." },
        field: { type: "string", description: "Short official box/form name (e.g. 'Form 04.012', 'Box 50', 'Skattemeldingen')." },
        value: { type: "string", description: "Exact copy-ready value using the user's real receipts/days in original currency." },
      },
      required: ["label", "field", "value"],
    };
    return {
      type: "object",
      properties: {
        headline: { type: "string", description: "Short 3-6 word summary line (e.g. '71% DK · 29% NO (2026)')." },
        dkEntries: { type: "array", items: entrySchema, description: "Short copy-ready entries for skat.dk based ONLY on actual logged receipts/days." },
        noEntries: { type: "array", items: entrySchema, description: "Short copy-ready entries for skatteetaten.no based ONLY on actual logged receipts/days." },
        otherCurrencyNote: { type: "string", description: "Short one-line note if EUR/SEK/USD/GBP deductible receipts exist. Empty string if none." },
      },
      required: ["headline", "dkEntries", "noEntries", "otherCurrencyNote"],
    };
  }

  async function generateTaxReport({ apiKey, model, receipts, countryDays, activeTaxYear, taxProfile, dataHelper }) {
    if (!apiKey || !apiKey.trim()) {
      return buildLocalTaxReport({ receipts, countryDays, activeTaxYear, taxProfile, dataHelper });
    }
    const chosenModel = ALLOWED_MODELS.includes(model) ? model : DEFAULT_MODEL;
    const summaryText = buildVaultSummaryText((receipts || []).filter((r) => r.taxYear === activeTaxYear), dataHelper);
    const daysSummary = buildDaysSummaryText(countryDays, activeTaxYear);

    const systemInstruction = [
      NORDIC_TAX_LAW_MEMORY,
      "",
      "Task: Output ultra-short, concrete, copy-ready lines telling the user EXACTLY what they can write in their skat.dk and skatteetaten.no tax reports based ONLY on their actual logged receipts and actual logged workdays below.",
      "Do NOT write generic rules, paragraphs, or textbook advice. Only output items supported by their actual data, using exact amounts in their original currency (never combine NOK and DKK). Apply the known statutory caps silently.",
      "",
      `Active tax year: ${activeTaxYear}`,
      taxProfile?.savedRuleText ? `User's tax setup: ${taxProfile.savedRuleText}` : "",
      `Logged workdays: ${daysSummary}`,
      "Actual receipts (divided by currency):",
      summaryText,
    ]
      .filter(Boolean)
      .join("\n");

    const { data } = await callWithFallback({
      apiKey,
      chosenModel,
      systemInstruction,
      input: [{ type: "text", text: `Generate short copy-ready skat.dk and skatteetaten.no report entries for ${activeTaxYear}.` }],
      schema: buildTaxReportSchema(),
    });

    const parsed = parseJsonSafely(extractOutputText(data));
    return {
      headline: String(parsed.headline || `${activeTaxYear} report`).trim(),
      dkEntries: Array.isArray(parsed.dkEntries) ? parsed.dkEntries.slice(0, 6) : [],
      noEntries: Array.isArray(parsed.noEntries) ? parsed.noEntries.slice(0, 6) : [],
      otherCurrencyNote: String(parsed.otherCurrencyNote || "").trim(),
      updatedAt: Date.now(),
      source: "gemini",
    };
  }

  global.MindkeepGemini = {
    DEFAULT_MODEL,
    ALLOWED_MODELS,
    buildVaultSummaryText,
    buildDaysSummaryText,
    buildLocalTaxPlan,
    buildLocalTaxReport,
    analyze,
    personalize,
    generateTaxReport,
  };
})(window);
