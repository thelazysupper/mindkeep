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
          enum: ["receipt", "payslip", "answer"],
          description:
            "Use 'payslip' when the user uploaded a payslip / lønnsslipp / lønseddel / salary statement. Use 'receipt' when the user uploaded a receipt/invoice/expense or is logging a new expense. Use 'answer' for tax questions, calculations, or summaries.",
        },
        reply: {
          type: "string",
          description:
            "Short, concrete, scannable reply using line breaks and bullet points (• ). Never write long paragraphs of tax law text. Use the user's real numbers (payslips, receipts, DK/NO days) and show simple step-by-step calculations. Never combine different currencies into a single sum.",
        },
        receipts: {
          type: "array",
          description:
            "Extracted receipt(s) when intent is 'receipt'. Return empty array otherwise.",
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
        payslips: {
          type: "array",
          description:
            "Extracted payslip(s) when intent is 'payslip'. IMPORTANT: A single PDF may contain MANY payslips across multiple pages (e.g. monthly payslips from 2025 to 2026). Extract EVERY SINGLE payslip/month as its own object with the exact period (YYYY-MM) and taxYear (YYYY) from that page. Never skip older months or years. Return empty array otherwise.",
          items: {
            type: "object",
            properties: {
              employer: { type: "string", description: "Employer / company name." },
              period: { type: "string", description: "Pay period in YYYY-MM format (e.g. '2026-11')." },
              date: { type: "string", description: "Pay date in YYYY-MM-DD format." },
              taxYear: { type: "string", description: "4-digit tax year (e.g. '2026')." },
              currency: { type: "string", enum: ALLOWED_CURRENCIES },
              gross: { type: "number", description: "Gross salary / Bruttolønn for this period (0 if unreadable)." },
              taxWithheld: { type: "number", description: "Tax withheld / Forskuddstrekk / A-skat for this period (0 if unreadable)." },
              net: { type: "number", description: "Net paid out / Utbetalt for this period (0 if unreadable)." },
              socialSecurity: { type: "number", description: "Employee social security / trygdeavgift / AM-bidrag if separately shown, else 0." },
              pensionEmployee: { type: "number", description: "Employee pension deduction if shown, else 0." },
              note: { type: "string", description: "Short summary (e.g. feriepenger, bonus, trekkprosent, tabelltrekk)." },
            },
            required: ["employer", "period", "date", "taxYear", "currency", "gross", "taxWithheld", "net", "note"],
          },
        },
      },
      required: ["intent", "reply", "receipts", "payslips"],
    };
  }

  // Background tax law memory sent to Gemini on every call (never shown as static rule walls)
  const NORDIC_TAX_LAW_MEMORY = [
    "Silent tax knowledge (APPLY in calculations — do NOT recite as walls of law text):",
    "- Denmark (skat.dk, TastSelv / Blankett 04.012, 2026): Foreign union cap DKK 7,000 (Danish in Rubrik 50); A-kasse separate (no cap); rejsefradrag cap DKK 34,400 (losji DKK 268/day); kørselsfradrag > 24 km/day; velgørenhed cap DKK 20,000 (~26% tax value); non-Danish salary reported in DKK on Blankett 04.012 with double-tax relief based on actual DK/NO workdays; A1 form for EEA social security.",
    "- Norway (skatteetaten.no, Skattemeldingen): minstefradrag covers ordinary work expenses/home office/equipment; fagforeningsfradrag (NOK 8,250 for 2025), gavefradrag (≥ NOK 500/yr), reisefradrag (shortest distance − egenandel), and pendler (overnight + unreimbursed) are separate ON TOP of minstefradrag.",
    "- Always keep currencies strictly separated (NOK / DKK / EUR / SEK / USD / GBP). Never sum different currencies together.",
  ].join("\n");

  function buildRoleInstruction(chatRole) {
    if (chatRole === "skat") {
      return [
        "ASSIGNED ROLE — skat.dk (Skattestyrelsen, Danmark):",
        "- The user has explicitly chosen to talk to you as a Danish **skat.dk / Skattestyrelsen** advisor.",
        "- Answer strictly from the **Danish tax perspective** (TastSelv, Blankett 04.012, Rubrik 50, AM-bidrag 8%, personfradrag, bund-/kommuneskat, kørselsfradrag, rejsefradrag, velgørenhed, double-tax credit for tax paid in Norway).",
        "- Focus on what applies in Denmark and what the user should report in TastSelv. Express Danish tax calculations in **DKK** (if converting from NOK payslips, label the rough rate clearly as an estimate).",
        "- Respond in clear Danish or Norwegian Bokmål (matching the user's message language).",
      ].join("\n");
    }
    if (chatRole === "skatteetaten") {
      return [
        "ASSIGNED ROLE — skatteetaten.no (Skatteetaten, Norge):",
        "- The user has explicitly chosen to talk to you as a Norwegian **skatteetaten.no / Skatteetaten** advisor.",
        "- Answer strictly from the **Norwegian tax perspective** (Skattemeldingen, minstefradrag, fagforeningsfradrag, gavefradrag, reisefradrag, pendlerfradrag, forskuddstrekk, trygdeavgift, kreditfradrag).",
        "- Focus on what applies in Norway and what the user should check or enter in Skattemeldingen. Express Norwegian tax calculations in **NOK**.",
        "- Respond in clear Norwegian Bokmål.",
      ].join("\n");
    }
    return [
      "ASSIGNED ROLE — Generell (Mindkeep DK + NO):",
      "- You are Mindkeep's general cross-border tax advisor covering both Norway (skatteetaten.no) and Denmark (skat.dk) together.",
      "- Compare both countries side-by-side when relevant while keeping stored currencies strictly separated.",
    ].join("\n");
  }

  function buildSystemInstruction(context) {
    const { categories, activeTaxYear, defaultCurrency, today, summaryText, payslipsSummary, taxRule, daysSummary, chatRole } = context;
    const catList = categories.map((c) => `- ${c.id}: ${c.name}`).join("\n");
    const roleBlock = buildRoleInstruction(chatRole || "general");
    const ruleBlock = taxRule
      ? ["", "User's personal tax setup:", taxRule, ""].join("\n")
      : "";
    const daysBlock = daysSummary
      ? ["", `Logged workdays in ${activeTaxYear}: ${daysSummary}`, ""].join("\n")
      : "";
    const payslipsBlock = payslipsSummary
      ? ["", `Uploaded payslips in ${activeTaxYear} (income & withheld tax):`, payslipsSummary, ""].join("\n")
      : ["", `Uploaded payslips in ${activeTaxYear}: None uploaded yet.`, ""].join("\n");
    return [
      "You are Mindkeep, a clear, practical tax calculator & document assistant for Norway and Denmark.",
      "",
      roleBlock,
      "",
      `Today's date: ${today}`,
      `Active tax year: ${activeTaxYear}`,
      `Default currency: ${defaultCurrency}`,
      "",
      NORDIC_TAX_LAW_MEMORY,
      ruleBlock,
      daysBlock,
      payslipsBlock,
      "Current user receipts snapshot (strictly divided by currency):",
      summaryText || "No receipts logged yet.",
      "",
      "CRITICAL REPLY STYLE (follow strictly!):",
      "- DIRECTLY answer the exact question the user just asked — especially follow-ups like 'Ja, men hva blir resultatet?', 'Hva hvis...', 'Hvorfor?', 'Regn ut'.",
      "- Do NOT repeat a canned summary of payslips + generic 'Handlinger' bullets when the user asked a specific question or follow-up!",
      "- Do NOT recite walls of legal text or tell the user to 'check skat.dk / skatteetaten.no' instead of answering.",
      "- When the user asks for a tax RESULT (e.g. restskatt / tilgode / hva må jeg betale / hva får jeg igjen), ACTUALLY CALCULATE a realistic step-by-step estimate using their real numbers:",
      "  * State clearly at the top of the calc that currency conversion is ONLY an approximate estimate (e.g. `1 NOK ≈ 0,65 DKK`), while keeping stored totals separate.",
      "  * For Denmark (skat.dk estimate, 2026 rough guide): AM-bidrag 8% of gross → subtract personfradrag (~DKK 54 100 in 2026; ~DKK 51 600 in 2025) + relevant logged deductions → apply ~37% combined bundskat+kommuneskat (and note topskat if income is high) → subtract already-withheld tax from Norway (kreditfradrag, converted at same rough rate, capped at the DK tax on that NO-earned share) → clearly show **Estimert resultat: ca. X DKK i restskatt / tilgode**.",
      "  * Be honest about what the user's logged workday split means (e.g. note clearly if only 31 days are logged so far vs a full year!).",
      "  * Finish with ONE short note (1 line) about what could move the number (eksakt valutakurs, kommune, A1-status, evt. feriepenger/fradrag).",
      "- Use real line breaks (`\\n`) and short bullet points (`• `). Never repeat the same answer twice in a row.",
      "",
      "Extraction rules:",
      "- If the uploaded file is a payslip (lønnsslipp, lønseddel, salary statement, forskuddstrekk, A-skat, bruttolønn, utbetalt): set intent='payslip', populate `payslips` with EVERY SINGLE payslip/month found across ALL pages of the PDF (exact `period` YYYY-MM, `date` YYYY-MM-DD, `taxYear` YYYY), leave `receipts` empty `[]`, and reply with a clean bulleted summary grouped per year and currency (count, Brutto, Skatt trukket + %, Netto).",
      "- If the uploaded file is a receipt/invoice: set intent='receipt', populate `receipts` using the best category ID below, leave `payslips` empty `[]`.",
      catList,
      "- If the user asks a question about tax, income, deductions, or splits: set intent='answer', leave `receipts` and `payslips` empty `[]`.",
      "- Always keep stored currencies strictly separated (NOK / DKK / EUR / SEK / USD / GBP). Only use a rough FX rate when explicitly showing a labeled comparison/estimate calculation.",
      "- Respond in Norwegian Bokmål (or Danish if the user writes in Danish). No emojis.",
      "- Respond strictly with valid JSON matching the requested schema.",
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

  function normalizePayslip(raw, context) {
    const num = (v) => {
      const n = Number(v);
      return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0;
    };
    const currency = String(raw?.currency || context.defaultCurrency || "NOK").toUpperCase();
    const date = /^\d{4}-\d{2}-\d{2}$/.test(String(raw?.date || "")) ? String(raw.date) : context.today;
    const rawPeriod = String(raw?.period || "");
    const period = /^\d{4}-\d{2}$/.test(rawPeriod) ? rawPeriod : date.slice(0, 7);
    const rawYear = String(raw?.taxYear || period.slice(0, 4));
    const taxYear = ["2024", "2025", "2026"].includes(rawYear) ? rawYear : context.activeTaxYear;
    const gross = num(raw?.gross);
    const taxWithheld = num(raw?.taxWithheld);
    const netRaw = num(raw?.net);
    const socialSecurity = num(raw?.socialSecurity);
    const pensionEmployee = num(raw?.pensionEmployee);
    const net = netRaw > 0 ? netRaw : gross > 0 ? Math.max(0, Math.round((gross - taxWithheld - socialSecurity - pensionEmployee) * 100) / 100) : 0;

    return {
      employer: String(raw?.employer || "Arbeidsgiver").trim() || "Arbeidsgiver",
      period,
      date,
      taxYear,
      currency: ALLOWED_CURRENCIES.includes(currency) ? currency : context.defaultCurrency || "NOK",
      gross,
      taxWithheld,
      net,
      socialSecurity,
      pensionEmployee,
      note: String(raw?.note || "").trim(),
      parsedBy: "gemini",
    };
  }

  function buildPayslipsSummaryText(payslips, dataHelper, activeTaxYear) {
    const list = payslips || [];
    if (!list.length) return "No payslips uploaded yet.";
    const years = Array.from(new Set(list.map((p) => p.taxYear || activeTaxYear))).sort().reverse();
    const lines = [];
    for (const year of years) {
      const yrList = list.filter((p) => (p.taxYear || activeTaxYear) === year);
      const groups = dataHelper.groupPayslipsByCurrency(yrList);
      lines.push(`Tax year ${year} (${yrList.length} ${yrList.length === 1 ? "payslip" : "payslips"}):`);
      for (const g of groups) {
        lines.push(
          `  - ${g.currency} (${g.count}): Gross ${dataHelper.formatMoney(
            g.gross,
            g.currency
          )}, Tax withheld ${dataHelper.formatMoney(g.taxWithheld, g.currency)} (${g.effectiveTaxRate}%), Net ${dataHelper.formatMoney(
            g.net,
            g.currency
          )}`
        );
        for (const p of g.items.slice(0, 12)) {
          lines.push(
            `      • ${p.period} (${p.employer}): gross ${dataHelper.formatMoney(p.gross, g.currency)}, tax ${dataHelper.formatMoney(
              p.taxWithheld,
              g.currency
            )}, net ${dataHelper.formatMoney(p.net, g.currency)}`
          );
        }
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

  async function analyze({ apiKey, model, text, attachments, history, context }) {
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

    const recentHistory = Array.isArray(history)
      ? history
          .filter((h) => h && h.text)
          .slice(-10)
          .map((h) => `${h.role === "user" ? "Bruker" : "Mindkeep"}: ${h.text}`)
          .join("\n")
      : "";

    const basePromptText =
      (text || "").trim() ||
      (attachments?.length
        ? `Please read ${attachments.length === 1 ? "this document/receipt" : "these documents/receipts"} automatically and extract the details.`
        : "");

    const promptText = recentHistory
      ? `Tidligere i denne samtalen (bruk dette til å forstå oppfølgingsspørsmål):\n${recentHistory}\n\nNy melding fra bruker:\n${basePromptText}`
      : basePromptText;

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
    const payslips = Array.isArray(parsed.payslips)
      ? parsed.payslips.map((item) => normalizePayslip(item, context))
      : [];

    let intent = "answer";
    if (parsed.intent === "payslip" || payslips.length > 0) intent = "payslip";
    else if (parsed.intent === "receipt" || receipts.length > 0) intent = "receipt";

    return {
      intent,
      reply:
        String(parsed.reply || "").trim() ||
        (payslips.length ? "Lønnsslipp registrert:" : receipts.length ? "Kvittering registrert:" : "Ferdig."),
      receipts,
      payslips,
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
    buildPayslipsSummaryText,
    buildDaysSummaryText,
    buildLocalTaxPlan,
    buildLocalTaxReport,
    analyze,
    personalize,
    generateTaxReport,
  };
})(window);
