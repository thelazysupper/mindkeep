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
            },
            required: ["merchant", "amount", "currency", "category", "date", "taxYear", "status", "note"],
          },
        },
      },
      required: ["intent", "reply", "receipts"],
    };
  }

  function buildSystemInstruction(context) {
    const { categories, activeTaxYear, defaultCurrency, today, summaryText } = context;
    const catList = categories.map((c) => `- ${c.id}: ${c.name}`).join("\n");
    return [
      "You are Mindkeep, a calm, concise personal tax documentation assistant.",
      "Your job is to automatically read uploaded receipt images and PDF invoices, extract accurate expense data, and answer questions about the user's tax documentation.",
      "",
      `Today's date: ${today}`,
      `Active tax year: ${activeTaxYear}`,
      `Default currency (only when document/text has no currency): ${defaultCurrency}`,
      "",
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

  async function analyze({ apiKey, model, text, attachments, context }) {
    if (!apiKey || !apiKey.trim()) {
      throw new Error("Missing Gemini API key.");
    }
    const chosenModel = ALLOWED_MODELS.includes(model) ? model : DEFAULT_MODEL;
    const input = [];

    // Attach images & PDFs as multimodal content blocks so Gemini reads them automatically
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
        system_instruction: buildSystemInstruction(context),
        input,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: buildReceiptSchema(context.categories),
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

  global.MindkeepGemini = {
    DEFAULT_MODEL,
    ALLOWED_MODELS,
    buildVaultSummaryText,
    analyze,
  };
})(window);
