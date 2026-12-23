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

  function buildSystemInstruction(context) {
    const { categories, activeTaxYear, defaultCurrency, today, summaryText, taxRule } = context;
    const catList = categories.map((c) => `- ${c.id}: ${c.name}`).join("\n");
    const ruleBlock = taxRule
      ? ["", "User's personal tax rule (follow this carefully when classifying deductibility and writing notes):", taxRule, ""].join("\n")
      : "";
    return [
      "You are Mindkeep, a calm, concise personal tax documentation assistant.",
      "Your job is to automatically read uploaded receipt images and PDF invoices, extract accurate expense data, and answer questions about the user's tax documentation.",
      "",
      `Today's date: ${today}`,
      `Active tax year: ${activeTaxYear}`,
      `Default currency (only when document/text has no currency): ${defaultCurrency}`,
      ruleBlock,
      "Rules:",
      "- Extract the FINAL TOTAL paid (including VAT/MVA if shown). Look closely at Norwegian (kr / NOK / MVA), Danish (kr / DKK / moms), Swedish (SEK), EUR (€), USD ($), and GBP (£) receipts.",
      "- NEVER combine or convert different currencies together (e.g. always report NOK, DKK, and EUR separately).",
      "- Choose the single best category ID from the list below:",
      catList,
      "- Mark status as 'deductible' for clearly work/tax-relevant expenses (home office, software, work travel, commute, union dues, charity, work equipment), 'review' if ambiguous or missing an amount, and 'personal' if clearly non-deductible.",
      "- Keep replies short, calm, and factual. Do not use emojis.",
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

  global.MindkeepGemini = {
    DEFAULT_MODEL,
    ALLOWED_MODELS,
    buildVaultSummaryText,
    buildLocalTaxPlan,
    analyze,
    personalize,
  };
})(window);
