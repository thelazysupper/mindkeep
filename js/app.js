/* ==========================================================================
   Mindkeep — Main Application Controller
   ========================================================================== */

(function () {
  const Data = window.MindkeepData;
  const Parser = window.MindkeepParser;
  const Gemini = window.MindkeepGemini;

  const state = Data.loadState();
  let activeView = "chat";
  let overviewCurrencyFilter = "ALL";
  let overviewDeductibleOnly = false;
  let openCategoryKeys = new Set();
  let pendingAttachments = [];
  let modalAttachment = null;
  let toastTimer = null;
  let recognition = null;
  let isListening = false;

  // DOM helpers
  const $ = (id) => document.getElementById(id);

  const els = {
    segmentedControl: document.querySelector(".segmented-control"),
    tabChat: $("tabChat"),
    tabOverview: $("tabOverview"),
    chatView: $("chatView"),
    overviewView: $("overviewView"),

    avatarInitial: $("avatarInitial"),
    profileBtn: $("profileBtn"),
    vaultBtn: $("vaultBtn"),
    vaultBadge: $("vaultBadge"),

    chatScroll: $("chatScroll"),
    chatEmpty: $("chatEmpty"),
    chatThread: $("chatThread"),
    dropOverlay: $("dropOverlay"),

    composerCard: $("composerCard"),
    pendingAttachments: $("pendingAttachments"),
    chatInput: $("chatInput"),
    attachBtn: $("attachBtn"),
    attachMenu: $("attachMenu"),
    menuUploadFile: $("menuUploadFile"),
    menuTakePhoto: $("menuTakePhoto"),
    menuManualEntry: $("menuManualEntry"),
    yearPillBtn: $("yearPillBtn"),
    yearPillLabel: $("yearPillLabel"),
    yearMenu: $("yearMenu"),
    scanBtn: $("scanBtn"),
    micBtn: $("micBtn"),
    primaryActionBtn: $("primaryActionBtn"),
    fileInput: $("fileInput"),
    cameraInput: $("cameraInput"),

    overviewSubtitle: $("overviewSubtitle"),
    overviewAddBtn: $("overviewAddBtn"),
    exportCsvBtn: $("exportCsvBtn"),
    currencyFilters: $("currencyFilters"),
    deductibleToggle: $("deductibleToggle"),
    currencyTotalsGrid: $("currencyTotalsGrid"),
    categoriesWrapper: $("categoriesWrapper"),

    vaultBackdrop: $("vaultBackdrop"),
    vaultDrawer: $("vaultDrawer"),
    vaultCountLabel: $("vaultCountLabel"),
    closeVaultBtn: $("closeVaultBtn"),
    vaultSearchInput: $("vaultSearchInput"),
    vaultList: $("vaultList"),

    receiptModalBackdrop: $("receiptModalBackdrop"),
    receiptModalTitle: $("receiptModalTitle"),
    closeReceiptModal: $("closeReceiptModal"),
    cancelReceiptModal: $("cancelReceiptModal"),
    receiptForm: $("receiptForm"),
    entryId: $("entryId"),
    entryMerchant: $("entryMerchant"),
    entryAmount: $("entryAmount"),
    entryCurrency: $("entryCurrency"),
    entryCategory: $("entryCategory"),
    entryDate: $("entryDate"),
    entryTaxYear: $("entryTaxYear"),
    entryStatus: $("entryStatus"),
    entryNote: $("entryNote"),
    modalFileInput: $("modalFileInput"),
    modalFileLabel: $("modalFileLabel"),
    modalAttachmentPreview: $("modalAttachmentPreview"),
    deleteEntryBtn: $("deleteEntryBtn"),

    profileModalBackdrop: $("profileModalBackdrop"),
    closeProfileModal: $("closeProfileModal"),
    profileNameInput: $("profileNameInput"),
    defaultCurrencySelect: $("defaultCurrencySelect"),
    geminiStatusPill: $("geminiStatusPill"),
    geminiApiKeyInput: $("geminiApiKeyInput"),
    geminiModelSelect: $("geminiModelSelect"),
    clearGeminiKeyBtn: $("clearGeminiKeyBtn"),
    exportJsonBtn: $("exportJsonBtn"),
    clearChatBtn: $("clearChatBtn"),
    resetSampleBtn: $("resetSampleBtn"),
    clearAllDataBtn: $("clearAllDataBtn"),

    lightboxBackdrop: $("lightboxBackdrop"),
    closeLightboxBtn: $("closeLightboxBtn"),
    lightboxImg: $("lightboxImg"),
    lightboxCaption: $("lightboxCaption"),

    toast: $("toast"),
  };

  /* ------------------------------------------------------------------------
     Utility helpers
     ------------------------------------------------------------------------ */

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function showToast(message) {
    if (toastTimer) clearTimeout(toastTimer);
    els.toast.textContent = message;
    els.toast.classList.add("is-visible");
    toastTimer = setTimeout(() => {
      els.toast.classList.remove("is-visible");
    }, 2600);
  }

  function persist() {
    Data.saveState(state);
    updateHeaderBadges();
  }

  function updateHeaderBadges() {
    const initial = (state.profileName || "A").trim().charAt(0).toUpperCase() || "A";
    els.avatarInitial.textContent = initial;
    els.yearPillLabel.textContent = state.activeTaxYear;

    const yearCount = state.receipts.filter((r) => r.taxYear === state.activeTaxYear).length;
    if (yearCount > 0) {
      els.vaultBadge.textContent = String(yearCount);
      els.vaultBadge.classList.remove("is-hidden");
    } else {
      els.vaultBadge.classList.add("is-hidden");
    }

    // Highlight active year inside menu
    els.yearMenu.querySelectorAll("[data-year]").forEach((btn) => {
      btn.classList.toggle("is-selected", btn.dataset.year === state.activeTaxYear);
    });
  }

  function statusLabel(status) {
    if (status === "deductible") return "Deductible";
    if (status === "review") return "Needs review";
    return "Non-deductible";
  }

  function nextStatus(status) {
    if (status === "deductible") return "review";
    if (status === "review") return "personal";
    return "deductible";
  }

  /* ------------------------------------------------------------------------
     Image / File Handling
     ------------------------------------------------------------------------ */

  function readFileAsAttachment(file) {
    return new Promise((resolve) => {
      const isImage = file.type.startsWith("image/");
      if (!isImage) {
        const pdfReader = new FileReader();
        pdfReader.onload = () => {
          const result = typeof pdfReader.result === "string" ? pdfReader.result : "";
          const base64 = result.includes(",") ? result.split(",")[1] : "";
          resolve({
            id: Data.createId("att"),
            name: file.name || "document.pdf",
            type: file.type || "application/pdf",
            dataUrl: null,
            rawBase64: base64 || null,
          });
        };
        pdfReader.onerror = () => {
          resolve({
            id: Data.createId("att"),
            name: file.name || "document.pdf",
            type: file.type || "application/pdf",
            dataUrl: null,
            rawBase64: null,
          });
        };
        pdfReader.readAsDataURL(file);
        return;
      }

      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const maxDim = 960;
          let { width, height } = img;
          if (width > maxDim || height > maxDim) {
            const ratio = Math.min(maxDim / width, maxDim / height);
            width = Math.round(width * ratio);
            height = Math.round(height * ratio);
          }
          const canvas = document.createElement("canvas");
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext("2d");
          ctx.drawImage(img, 0, 0, width, height);
          const dataUrl = canvas.toDataURL("image/jpeg", 0.72);
          resolve({
            id: Data.createId("att"),
            name: file.name || "receipt.jpg",
            type: "image/jpeg",
            dataUrl,
          });
        };
        img.onerror = () => {
          resolve({
            id: Data.createId("att"),
            name: file.name || "receipt.jpg",
            type: file.type,
            dataUrl: null,
          });
        };
        img.src = reader.result;
      };
      reader.onerror = () => {
        resolve({
          id: Data.createId("att"),
          name: file.name || "receipt.jpg",
          type: file.type,
          dataUrl: null,
        });
      };
      reader.readAsDataURL(file);
    });
  }

  async function queueFiles(fileList) {
    const files = Array.from(fileList || []).filter(
      (f) => f.type.startsWith("image/") || f.type === "application/pdf" || /\.pdf$/i.test(f.name)
    );
    if (!files.length) {
      showToast("Please select an image or PDF receipt");
      return;
    }
    for (const file of files.slice(0, 5)) {
      const att = await readFileAsAttachment(file);
      pendingAttachments.push(att);
    }
    renderPendingAttachments();
    updateComposerButtonState();
    if (activeView !== "chat") switchView("chat");
    els.chatInput.focus();
  }

  function renderPendingAttachments() {
    if (!pendingAttachments.length) {
      els.pendingAttachments.classList.add("is-hidden");
      els.pendingAttachments.innerHTML = "";
      return;
    }
    els.pendingAttachments.classList.remove("is-hidden");
    els.pendingAttachments.innerHTML = pendingAttachments
      .map(
        (att) => `
        <div class="pending-chip">
          ${
            att.dataUrl
              ? `<img src="${att.dataUrl}" alt="${escapeHtml(att.name)}" />`
              : `<span class="pending-file-icon" aria-hidden="true">${Data.iconSvg("file-text", "ui-icon-md")}</span>`
          }
          <span class="pending-file-name">${escapeHtml(att.name)}</span>
          <button type="button" class="pending-remove" data-remove-att="${escapeHtml(att.id)}" aria-label="Remove attachment">×</button>
        </div>`
      )
      .join("");
  }

  /* ------------------------------------------------------------------------
     View Switching (Chat / Overview)
     ------------------------------------------------------------------------ */

  function switchView(target) {
    activeView = target === "overview" ? "overview" : "chat";
    els.segmentedControl.setAttribute("data-active", activeView);

    const isChat = activeView === "chat";
    els.tabChat.classList.toggle("is-active", isChat);
    els.tabChat.setAttribute("aria-selected", String(isChat));
    els.tabOverview.classList.toggle("is-active", !isChat);
    els.tabOverview.setAttribute("aria-selected", String(!isChat));

    els.chatView.classList.toggle("is-active", isChat);
    els.chatView.setAttribute("aria-hidden", String(!isChat));
    els.overviewView.classList.toggle("is-active", !isChat);
    els.overviewView.setAttribute("aria-hidden", String(isChat));

    closeAllMenus();
    if (!isChat) {
      renderOverview();
    }
  }

  /* ------------------------------------------------------------------------
     Menus & Modals
     ------------------------------------------------------------------------ */

  function closeAllMenus() {
    els.attachMenu.classList.add("is-hidden");
    els.attachBtn.setAttribute("aria-expanded", "false");
    els.yearMenu.classList.add("is-hidden");
    els.yearPillBtn.setAttribute("aria-expanded", "false");
  }

  function openVault() {
    closeAllMenus();
    renderVault();
    els.vaultBackdrop.classList.remove("is-hidden");
    els.vaultDrawer.classList.add("is-open");
    els.vaultDrawer.setAttribute("aria-hidden", "false");
  }

  function closeVault() {
    els.vaultDrawer.classList.remove("is-open");
    els.vaultDrawer.setAttribute("aria-hidden", "true");
    setTimeout(() => els.vaultBackdrop.classList.add("is-hidden"), 220);
  }

  function openLightbox(src, caption) {
    if (!src) return;
    els.lightboxImg.src = src;
    els.lightboxCaption.textContent = caption || "";
    els.lightboxBackdrop.classList.remove("is-hidden");
    els.lightboxBackdrop.setAttribute("aria-hidden", "false");
  }

  function closeLightbox() {
    els.lightboxBackdrop.classList.add("is-hidden");
    els.lightboxBackdrop.setAttribute("aria-hidden", "true");
    els.lightboxImg.src = "";
  }

  function updateGeminiStatusPill() {
    const hasKey = Boolean((state.geminiApiKey || "").trim());
    els.geminiStatusPill.textContent = hasKey ? "Connected" : "Not set";
    els.geminiStatusPill.classList.toggle("is-connected", hasKey);
  }

  function openProfileModal() {
    closeAllMenus();
    els.profileNameInput.value = state.profileName || "Alex";
    els.defaultCurrencySelect.value = state.defaultCurrency || "NOK";
    els.geminiApiKeyInput.value = state.geminiApiKey || "";
    els.geminiModelSelect.value = state.geminiModel || Gemini.DEFAULT_MODEL;
    updateGeminiStatusPill();
    els.profileModalBackdrop.classList.remove("is-hidden");
    els.profileModalBackdrop.setAttribute("aria-hidden", "false");
  }

  function closeProfileModal() {
    els.profileModalBackdrop.classList.add("is-hidden");
    els.profileModalBackdrop.setAttribute("aria-hidden", "true");
  }

  function renderModalAttachmentPreview() {
    if (!modalAttachment) {
      els.modalAttachmentPreview.classList.add("is-hidden");
      els.modalAttachmentPreview.innerHTML = "";
      els.modalFileLabel.textContent = "Attach image or PDF receipt";
      return;
    }
    els.modalAttachmentPreview.classList.remove("is-hidden");
    els.modalFileLabel.textContent = "Replace attached file";
    els.modalAttachmentPreview.innerHTML = `
      ${
        modalAttachment.dataUrl
          ? `<img src="${modalAttachment.dataUrl}" alt="${escapeHtml(modalAttachment.name)}" data-preview-src="${modalAttachment.dataUrl}" data-preview-title="${escapeHtml(modalAttachment.name)}" />`
          : `<div class="receipt-thumb-icon" aria-hidden="true">${Data.iconSvg("file-text", "ui-icon-lg")}</div>`
      }
      <div class="attachment-preview-meta">
        <strong>${escapeHtml(modalAttachment.name)}</strong>
        <span>${modalAttachment.type === "application/pdf" ? "PDF document" : "Image attachment"}</span>
      </div>
      <button type="button" class="text-link-btn" id="removeModalAttachmentBtn">Remove</button>
    `;
    const rm = $("removeModalAttachmentBtn");
    if (rm) {
      rm.addEventListener("click", () => {
        modalAttachment = null;
        renderModalAttachmentPreview();
      });
    }
  }

  function openReceiptModal(existing = null, prefillDraft = null) {
    closeAllMenus();
    if (existing) {
      els.receiptModalTitle.textContent = "Edit Receipt";
      els.entryId.value = existing.id;
      els.entryMerchant.value = existing.merchant || "";
      els.entryAmount.value = existing.amount ? String(existing.amount) : "";
      els.entryCurrency.value = existing.currency || state.defaultCurrency || "NOK";
      els.entryCategory.value = existing.category || "other";
      els.entryDate.value = existing.date || Data.todayIso();
      els.entryTaxYear.value = existing.taxYear || state.activeTaxYear;
      els.entryStatus.value = existing.status || "deductible";
      els.entryNote.value = existing.note || "";
      modalAttachment = existing.attachment ? { ...existing.attachment } : null;
      els.deleteEntryBtn.classList.remove("is-hidden");
    } else {
      els.receiptModalTitle.textContent = "Add Receipt";
      els.entryId.value = "";
      els.entryMerchant.value = prefillDraft?.merchant || "";
      els.entryAmount.value = prefillDraft?.amount ? String(prefillDraft.amount) : "";
      els.entryCurrency.value = prefillDraft?.currency || state.defaultCurrency || "NOK";
      els.entryCategory.value = prefillDraft?.category || "home-office";
      els.entryDate.value = prefillDraft?.date || Data.todayIso();
      els.entryTaxYear.value = prefillDraft?.taxYear || state.activeTaxYear;
      els.entryStatus.value = prefillDraft?.status || "deductible";
      els.entryNote.value = prefillDraft?.note || "";
      modalAttachment = prefillDraft?.attachment || null;
      els.deleteEntryBtn.classList.add("is-hidden");
    }

    renderModalAttachmentPreview();
    els.receiptModalBackdrop.classList.remove("is-hidden");
    els.receiptModalBackdrop.setAttribute("aria-hidden", "false");
    setTimeout(() => els.entryMerchant.focus(), 60);
  }

  function closeReceiptModal() {
    els.receiptModalBackdrop.classList.add("is-hidden");
    els.receiptModalBackdrop.setAttribute("aria-hidden", "true");
  }

  /* ------------------------------------------------------------------------
     Chat Rendering & Submission
     ------------------------------------------------------------------------ */

  function scrollChatToBottom() {
    requestAnimationFrame(() => {
      els.chatScroll.scrollTop = els.chatScroll.scrollHeight;
    });
  }

  function updateComposerButtonState() {
    const hasContent = els.chatInput.value.trim().length > 0 || pendingAttachments.length > 0;
    els.primaryActionBtn.classList.toggle("has-content", hasContent);
    els.primaryActionBtn.setAttribute(
      "aria-label",
      hasContent ? "Send receipt or message" : "Quick add receipt"
    );
  }

  function autoResizeTextarea() {
    els.chatInput.style.height = "auto";
    els.chatInput.style.height = `${Math.min(els.chatInput.scrollHeight, 140)}px`;
  }

  function renderReceiptCardHtml(receipt) {
    const cat = Data.getCategory(receipt.category);
    const hasImg = receipt.attachment && receipt.attachment.dataUrl;
    const isPdf = receipt.attachment && !hasImg;

    return `
      <div class="chat-receipt-card" data-receipt-card="${escapeHtml(receipt.id)}">
        <div class="receipt-card-top">
          ${
            hasImg
              ? `<img class="receipt-thumb" src="${receipt.attachment.dataUrl}" alt="${escapeHtml(receipt.merchant)}" data-preview-src="${receipt.attachment.dataUrl}" data-preview-title="${escapeHtml(receipt.merchant)}" />`
              : `<div class="receipt-thumb-icon" aria-hidden="true">${Data.iconSvg(isPdf ? "file-text" : cat.icon, "ui-icon-lg")}</div>`
          }
          <div class="receipt-main">
            <h3 class="receipt-merchant">${escapeHtml(receipt.merchant)}</h3>
            <div class="receipt-meta-line">
              <span>${escapeHtml(Data.formatDateShort(receipt.date))}</span>
              <span>·</span>
              <span>${escapeHtml(receipt.taxYear)}</span>
              ${receipt.attachment ? `<span>· ${escapeHtml(receipt.attachment.name)}</span>` : ""}
            </div>
          </div>
          <div class="receipt-amount-col">
            <div class="receipt-amount">${escapeHtml(Data.formatMoney(receipt.amount, receipt.currency))}</div>
          </div>
        </div>
        <div class="receipt-card-tags">
          <span class="cur-badge" data-cur="${escapeHtml(receipt.currency)}">${escapeHtml(receipt.currency)}</span>
          <span class="cat-pill">${Data.iconSvg(cat.icon, "ui-icon-xs")} ${escapeHtml(cat.name)}</span>
          <button
            type="button"
            class="status-pill"
            data-status="${escapeHtml(receipt.status)}"
            data-toggle-status="${escapeHtml(receipt.id)}"
            title="Tap to change tax status"
          >${statusLabel(receipt.status)}</button>
          ${receipt.parsedBy === "gemini" ? `<span class="ai-badge">${Data.iconSvg("sparkles", "ui-icon-xs")} Read by Gemini</span>` : ""}
        </div>
        <div class="receipt-card-actions">
          <div class="card-action-group">
            <button type="button" class="text-link-btn" data-edit-receipt="${escapeHtml(receipt.id)}">Edit details</button>
            <button type="button" class="text-link-btn" data-delete-receipt="${escapeHtml(receipt.id)}">Remove</button>
          </div>
          <button type="button" class="text-link-btn is-accent" data-goto-overview="${escapeHtml(receipt.currency)}">Overview →</button>
        </div>
      </div>
    `;
  }

  function renderSummaryCardHtml(summary) {
    if (!summary.groups.length) {
      return `
        <div class="chat-summary-card">
          <div class="summary-card-head">
            <span>${escapeHtml(summary.title)}</span>
          </div>
          <p class="msg-assistant-text" style="padding:0">No matching receipts found for ${escapeHtml(state.activeTaxYear)}.</p>
        </div>
      `;
    }
    return `
      <div class="chat-summary-card">
        <div class="summary-card-head">
          <span>${escapeHtml(summary.title)}</span>
          <span>Divided by currency</span>
        </div>
        ${summary.groups
          .map(
            (g) => `
          <div class="summary-currency-row">
            <div class="summary-currency-left">
              <span class="cur-badge" data-cur="${escapeHtml(g.currency)}">${escapeHtml(g.currency)}</span>
              <span class="summary-count">${g.count} ${g.count === 1 ? "receipt" : "receipts"}</span>
            </div>
            <span class="summary-val">${escapeHtml(Data.formatMoney(g.total, g.currency))}</span>
          </div>`
          )
          .join("")}
        <div class="receipt-card-actions" style="border-top:none;padding-top:2px;">
          <span class="summary-count">Currencies are never combined</span>
          <button type="button" class="text-link-btn is-accent" data-goto-overview="ALL">Open Overview →</button>
        </div>
      </div>
    `;
  }

  function renderChat() {
    const hasMessages = state.messages.length > 0;
    els.chatEmpty.classList.toggle("is-hidden", hasMessages);
    els.chatThread.classList.toggle("is-hidden", !hasMessages);

    if (!hasMessages) {
      els.chatThread.innerHTML = "";
      return;
    }

    els.chatThread.innerHTML = state.messages
      .map((msg) => {
        if (msg.role === "user") {
          const thumbs = (msg.attachments || [])
            .map((a) =>
              a.dataUrl
                ? `<img class="msg-user-thumb" src="${a.dataUrl}" alt="${escapeHtml(a.name)}" data-preview-src="${a.dataUrl}" data-preview-title="${escapeHtml(a.name)}" />`
                : `<span class="msg-user-file-chip">${Data.iconSvg("file-text", "ui-icon-sm")} ${escapeHtml(a.name)}</span>`
            )
            .join("");
          return `
            <div class="msg-row is-user">
              <div class="msg-bubble-user">
                ${thumbs ? `<div class="msg-user-thumbs">${thumbs}</div>` : ""}
                ${msg.text ? `<div>${escapeHtml(msg.text)}</div>` : ""}
              </div>
            </div>
          `;
        }

        // Transient thinking / file reading indicator
        if (msg.thinking) {
          return `
            <div class="msg-row is-assistant">
              <div class="msg-thinking">
                <span class="thinking-dot" aria-hidden="true"></span>
                <span>${escapeHtml(msg.text || "Reading with Gemini…")}</span>
              </div>
            </div>
          `;
        }

        // Assistant message
        let extra = "";
        if (msg.receiptId) {
          const r = state.receipts.find((item) => item.id === msg.receiptId);
          if (r) {
            extra = renderReceiptCardHtml(r);
          } else {
            extra = `<div class="msg-assistant-text" style="font-style:italic;color:var(--text-muted)">Receipt removed.</div>`;
          }
        } else if (msg.summary) {
          extra = renderSummaryCardHtml(msg.summary);
        }

        return `
          <div class="msg-row is-assistant">
            ${msg.text ? `<div class="msg-assistant-text">${msg.text}</div>` : ""}
            ${extra}
          </div>
        `;
      })
      .join("");
  }

  async function handleSend() {
    const text = els.chatInput.value.trim();
    const attachments = pendingAttachments.slice();
    if (!text && !attachments.length) {
      openReceiptModal();
      return;
    }

    // Record user message
    state.messages.push({
      id: Data.createId("msg"),
      role: "user",
      text,
      attachments: attachments.map((a) => ({ name: a.name, type: a.type, dataUrl: a.dataUrl })),
      createdAt: Date.now(),
    });

    // Clear composer immediately
    els.chatInput.value = "";
    pendingAttachments = [];
    renderPendingAttachments();
    autoResizeTextarea();
    updateComposerButtonState();

    // If Gemini API key is configured, read files & messages with Gemini automatically
    const apiKey = (state.geminiApiKey || "").trim();
    if (apiKey && Gemini) {
      const thinkingId = Data.createId("msg_think");
      state.messages.push({
        id: thinkingId,
        role: "assistant",
        thinking: true,
        text: attachments.length
          ? `Reading ${attachments.length === 1 ? attachments[0].name : `${attachments.length} files`} with Gemini…`
          : "Thinking with Gemini…",
        createdAt: Date.now(),
      });
      renderChat();
      scrollChatToBottom();

      try {
        const result = await Gemini.analyze({
          apiKey,
          model: state.geminiModel || Gemini.DEFAULT_MODEL,
          text,
          attachments,
          context: {
            categories: Data.CATEGORIES,
            activeTaxYear: state.activeTaxYear,
            defaultCurrency: state.defaultCurrency,
            today: Data.todayIso(),
            summaryText: Gemini.buildVaultSummaryText(state.receipts, Data),
          },
        });

        // Remove transient thinking bubble
        state.messages = state.messages.filter((m) => m.id !== thinkingId);

        if (result.intent === "receipt" && result.receipts.length > 0) {
          result.receipts.forEach((extracted, idx) => {
            const linkedAtt = attachments[idx] || (attachments.length === 1 ? attachments[0] : null);
            const receipt = {
              id: Data.createId("rcp"),
              ...extracted,
              attachment: linkedAtt ? { name: linkedAtt.name, type: linkedAtt.type, dataUrl: linkedAtt.dataUrl } : null,
              createdAt: Date.now() + idx,
            };
            state.receipts.unshift(receipt);
            state.messages.push({
              id: Data.createId("msg"),
              role: "assistant",
              text: idx === 0 ? escapeHtml(result.reply) : "",
              receiptId: receipt.id,
              createdAt: Date.now() + idx + 1,
            });
          });
          showToast(
            result.receipts.length === 1
              ? `Gemini saved ${Data.formatMoney(result.receipts[0].amount, result.receipts[0].currency)}`
              : `Gemini saved ${result.receipts.length} receipts`
          );
        } else {
          state.messages.push({
            id: Data.createId("msg"),
            role: "assistant",
            text: escapeHtml(result.reply),
            createdAt: Date.now(),
          });
        }

        persist();
        renderChat();
        scrollChatToBottom();
        if (activeView === "overview") renderOverview();
        return;
      } catch (err) {
        state.messages = state.messages.filter((m) => m.id !== thinkingId);
        state.messages.push({
          id: Data.createId("msg"),
          role: "assistant",
          text: `Gemini couldn't read that (${escapeHtml(err.message)}). Falling back to local parsing.`,
          createdAt: Date.now(),
        });
      }
    }

    // Local parser fallback when no Gemini key is set or API call fails
    if (attachments.length > 0) {
      attachments.forEach((att, idx) => {
        const parsed = Parser.parseMessage(idx === 0 ? text : "", att, state.defaultCurrency, state.activeTaxYear);
        const receipt = {
          id: Data.createId("rcp"),
          ...parsed.draft,
          attachment: { name: att.name, type: att.type, dataUrl: att.dataUrl },
          createdAt: Date.now() + idx,
        };
        state.receipts.unshift(receipt);
        const noteText = parsed.needsAmount
          ? `Saved <strong>${escapeHtml(att.name)}</strong> to ${escapeHtml(receipt.taxYear)}. Add the amount below so your totals stay accurate:`
          : `Saved to <strong>${escapeHtml(Data.getCategory(receipt.category).name)}</strong> (${escapeHtml(receipt.currency)}):`;

        state.messages.push({
          id: Data.createId("msg"),
          role: "assistant",
          text: noteText,
          receiptId: receipt.id,
          createdAt: Date.now() + idx + 1,
        });

        if (attachments.length === 1 && parsed.needsAmount) {
          setTimeout(() => openReceiptModal(receipt), 240);
        }
      });
      persist();
      renderChat();
      scrollChatToBottom();
      if (activeView === "overview") renderOverview();
      showToast(`${attachments.length} ${attachments.length === 1 ? "receipt" : "receipts"} saved`);
      return;
    }

    // Text-only message: receipt or query
    const result = Parser.parseMessage(text, null, state.defaultCurrency, state.activeTaxYear);

    if (result.type === "help") {
      state.messages.push({
        id: Data.createId("msg"),
        role: "assistant",
        text: `Drop a photo or PDF invoice here, or type an expense like <strong>"Vy train pass 1280 NOK commute"</strong> or <strong>"DSB Copenhagen 418 DKK travel"</strong>. You can also ask <strong>"Show totals"</strong> or <strong>"How much in DKK?"</strong>.`,
        createdAt: Date.now(),
      });
    } else if (result.type === "summary") {
      const filtered = state.receipts.filter((r) => {
        if (r.taxYear !== state.activeTaxYear) return false;
        if (result.currencyFilter && r.currency !== result.currencyFilter) return false;
        if (result.categoryFilter && r.category !== result.categoryFilter) return false;
        return true;
      });
      const groups = Data.groupByCurrency(filtered).map((g) => ({
        currency: g.currency,
        total: g.total,
        count: g.count,
      }));
      const titleParts = [state.activeTaxYear];
      if (result.categoryFilter) titleParts.push(Data.getCategory(result.categoryFilter).name);
      if (result.currencyFilter) titleParts.push(result.currencyFilter);
      state.messages.push({
        id: Data.createId("msg"),
        role: "assistant",
        text: groups.length
          ? `Here are your divided totals for <strong>${escapeHtml(titleParts.join(" · "))}</strong>:`
          : `I couldn't find any receipts matching that filter in <strong>${escapeHtml(state.activeTaxYear)}</strong>.`,
        summary: {
          title: `${titleParts.join(" · ")} Summary`,
          groups,
        },
        createdAt: Date.now(),
      });
    } else {
      const receipt = {
        id: Data.createId("rcp"),
        ...result.draft,
        attachment: null,
        createdAt: Date.now(),
      };
      state.receipts.unshift(receipt);
      const msgText = result.needsAmount
        ? `I logged this entry in <strong>${escapeHtml(receipt.currency)}</strong> — please fill in the amount:`
        : `Logged under <strong>${escapeHtml(Data.getCategory(receipt.category).name)}</strong> in <strong>${escapeHtml(receipt.currency)}</strong>:`;

      state.messages.push({
        id: Data.createId("msg"),
        role: "assistant",
        text: msgText,
        receiptId: receipt.id,
        createdAt: Date.now(),
      });
      if (result.needsAmount) {
        setTimeout(() => openReceiptModal(receipt), 220);
      } else {
        showToast(`Saved ${Data.formatMoney(receipt.amount, receipt.currency)}`);
      }
    }

    persist();
    renderChat();
    scrollChatToBottom();
    if (activeView === "overview") renderOverview();
  }

  /* ------------------------------------------------------------------------
     Overview Rendering (Divided Currencies + Totals & Categories)
     ------------------------------------------------------------------------ */

  function renderOverview() {
    const yearReceipts = state.receipts.filter((r) => r.taxYear === state.activeTaxYear);
    const scopedReceipts = overviewDeductibleOnly
      ? yearReceipts.filter((r) => r.status === "deductible")
      : yearReceipts;

    const allGroups = Data.groupByCurrency(scopedReceipts);
    const availableCurrencies = allGroups.map((g) => g.currency);

    if (overviewCurrencyFilter !== "ALL" && !availableCurrencies.includes(overviewCurrencyFilter)) {
      overviewCurrencyFilter = "ALL";
    }

    els.overviewSubtitle.textContent = `${state.activeTaxYear} · ${scopedReceipts.length} ${
      scopedReceipts.length === 1 ? "document" : "documents"
    } · Strictly divided by currency`;
    els.deductibleToggle.classList.toggle("is-active", overviewDeductibleOnly);
    els.deductibleToggle.setAttribute("aria-pressed", String(overviewDeductibleOnly));

    // Currency filter pills
    const filterButtons = [
      `<button type="button" class="currency-chip ${overviewCurrencyFilter === "ALL" ? "is-active" : ""}" data-filter-cur="ALL">All (divided)</button>`,
      ...availableCurrencies.map(
        (cur) =>
          `<button type="button" class="currency-chip ${overviewCurrencyFilter === cur ? "is-active" : ""}" data-filter-cur="${escapeHtml(cur)}">${escapeHtml(cur)}</button>`
      ),
    ];
    els.currencyFilters.innerHTML = filterButtons.join("");

    if (!allGroups.length) {
      els.currencyTotalsGrid.innerHTML = "";
      els.categoriesWrapper.classList.remove("is-multi-col");
      els.categoriesWrapper.innerHTML = `
        <div class="overview-empty">
          <h3>No receipts for ${escapeHtml(state.activeTaxYear)}</h3>
          <p>${
            overviewDeductibleOnly
              ? "Try turning off the deductible filter, or add a receipt in Chat."
              : "Send a receipt photo, PDF, or expense message in Chat to start collecting documentation."
          }</p>
          <button type="button" class="btn-primary" id="emptyGoChatBtn">Add first receipt</button>
        </div>
      `;
      const btn = $("emptyGoChatBtn");
      if (btn) btn.addEventListener("click", () => switchView("chat"));
      return;
    }

    // Divided currency total cards
    els.currencyTotalsGrid.innerHTML = allGroups
      .map((g) => {
        const isSelected = overviewCurrencyFilter === g.currency;
        return `
          <button
            type="button"
            class="currency-total-card ${isSelected ? "is-selected" : ""}"
            data-select-cur="${escapeHtml(g.currency)}"
          >
            <div class="ctc-head">
              <span class="cur-badge" data-cur="${escapeHtml(g.currency)}">${escapeHtml(g.currency)}</span>
              <span class="ctc-count">${g.count} ${g.count === 1 ? "receipt" : "receipts"}</span>
            </div>
            <div class="ctc-amount">${escapeHtml(Data.formatMoney(g.total, g.currency))}</div>
            <div class="ctc-foot">
              <span>Deductible</span>
              <span class="ctc-deductible">${escapeHtml(Data.formatMoney(g.deductibleTotal, g.currency))}</span>
            </div>
          </button>
        `;
      })
      .join("");

    // Category breakdowns grouped strictly per currency
    const visibleGroups =
      overviewCurrencyFilter === "ALL"
        ? allGroups
        : allGroups.filter((g) => g.currency === overviewCurrencyFilter);

    els.categoriesWrapper.classList.toggle("is-multi-col", visibleGroups.length >= 2);
    els.categoriesWrapper.innerHTML = visibleGroups
      .map((g) => {
        const rowsHtml = g.categories
          .map((cb) => {
            const pct = g.total > 0 ? Math.max(4, Math.round((cb.total / g.total) * 100)) : 0;
            const key = `${g.currency}::${cb.category.id}`;
            const isOpen = openCategoryKeys.has(key);
            return `
              <div class="cat-group ${isOpen ? "is-open" : ""}" data-cat-group="${escapeHtml(key)}">
                <button type="button" class="cat-row" data-toggle-cat="${escapeHtml(key)}" aria-expanded="${String(isOpen)}">
                  <div class="cat-row-top">
                    <div class="cat-row-left">
                      <span class="cat-icon-box" aria-hidden="true">${Data.iconSvg(cb.category.icon, "ui-icon-md")}</span>
                      <span class="cat-name">${escapeHtml(cb.category.name)}</span>
                      <span class="cat-count">${cb.items.length}</span>
                    </div>
                    <div class="cat-row-right">
                      <span class="cat-total">${escapeHtml(Data.formatMoney(cb.total, g.currency))}</span>
                      <svg class="cat-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <polyline points="6 9 12 15 18 9" />
                      </svg>
                    </div>
                  </div>
                  <div class="cat-bar-track" aria-hidden="true">
                    <div class="cat-bar-fill" style="width: ${pct}%"></div>
                  </div>
                </button>
                <div class="cat-items">
                  ${cb.items
                    .map(
                      (item) => `
                    <button type="button" class="cat-item-row" data-edit-receipt="${escapeHtml(item.id)}">
                      <div class="cat-item-left">
                        <span class="cat-item-merchant">${escapeHtml(item.merchant)}</span>
                        <span class="cat-item-meta">${escapeHtml(Data.formatDateShort(item.date))} · ${escapeHtml(statusLabel(item.status))}${item.attachment ? ` · <span class="inline-attach-icon" title="Has attachment">${Data.iconSvg("paperclip", "ui-icon-xs")}</span>` : ""}</span>
                      </div>
                      <span class="cat-item-amount">${escapeHtml(Data.formatMoney(item.amount, item.currency))}</span>
                    </button>`
                    )
                    .join("")}
                </div>
              </div>
            `;
          })
          .join("");

        return `
          <div class="currency-section">
            <div class="currency-section-head">
              <div class="csh-left">
                <span class="cur-badge" data-cur="${escapeHtml(g.currency)}">${escapeHtml(g.currency)}</span>
                <h3 class="csh-title">Categories</h3>
              </div>
              <span class="csh-total">${escapeHtml(Data.formatMoney(g.total, g.currency))}</span>
            </div>
            <div class="cat-list">${rowsHtml}</div>
          </div>
        `;
      })
      .join("");
  }

  /* ------------------------------------------------------------------------
     Vault Drawer
     ------------------------------------------------------------------------ */

  function renderVault() {
    const query = (els.vaultSearchInput.value || "").trim().toLowerCase();
    const list = state.receipts
      .filter((r) => {
        if (!query) return true;
        const cat = Data.getCategory(r.category).name;
        return [r.merchant, r.currency, r.taxYear, cat, r.note, r.attachment?.name]
          .filter(Boolean)
          .some((field) => String(field).toLowerCase().includes(query));
      })
      .sort((a, b) => (b.date || "").localeCompare(a.date || ""));

    const totalCount = state.receipts.length;
    const yearCount = state.receipts.filter((r) => r.taxYear === state.activeTaxYear).length;
    els.vaultCountLabel.textContent = query
      ? `${list.length} matching`
      : yearCount === totalCount
      ? `${totalCount} ${totalCount === 1 ? "document" : "documents"} stored`
      : `${yearCount} in ${state.activeTaxYear} · ${totalCount} total`;

    if (!list.length) {
      els.vaultList.innerHTML = `<p class="msg-assistant-text" style="text-align:center;margin-top:24px;">No matching documents.</p>`;
      return;
    }

    els.vaultList.innerHTML = list
      .map((r) => {
        const cat = Data.getCategory(r.category);
        const hasImg = r.attachment && r.attachment.dataUrl;
        return `
          <button type="button" class="vault-item" data-edit-receipt="${escapeHtml(r.id)}">
            ${
              hasImg
                ? `<img class="vault-item-thumb" src="${r.attachment.dataUrl}" alt="${escapeHtml(r.merchant)}" />`
                : `<span class="vault-item-icon" aria-hidden="true">${Data.iconSvg(cat.icon, "ui-icon-md")}</span>`
            }
            <div class="vault-item-info">
              <div class="vault-item-title">${escapeHtml(r.merchant)}</div>
              <div class="vault-item-sub">${escapeHtml(r.taxYear)} · ${escapeHtml(cat.name)}${r.attachment ? ` · <span class="inline-attach-icon" title="Has attachment">${Data.iconSvg("paperclip", "ui-icon-xs")}</span>` : ""}</div>
            </div>
            <span class="vault-item-amount">${escapeHtml(Data.formatMoney(r.amount, r.currency))}</span>
          </button>
        `;
      })
      .join("");
  }

  /* ------------------------------------------------------------------------
     Exports
     ------------------------------------------------------------------------ */

  function downloadFile(filename, content, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function exportCsv() {
    const rows = state.receipts
      .filter((r) => r.taxYear === state.activeTaxYear)
      .filter((r) => (overviewCurrencyFilter === "ALL" ? true : r.currency === overviewCurrencyFilter))
      .filter((r) => (overviewDeductibleOnly ? r.status === "deductible" : true))
      .sort((a, b) => a.currency.localeCompare(b.currency) || (b.date || "").localeCompare(a.date || ""));

    if (!rows.length) {
      showToast("No receipts to export");
      return;
    }

    const header = ["Date", "Tax Year", "Merchant", "Category", "Currency", "Amount", "Tax Status", "Attachment", "Note"];
    const csvCell = (val) => `"${String(val ?? "").replace(/"/g, '""')}"`;
    const lines = [header.map(csvCell).join(",")];
    for (const r of rows) {
      lines.push(
        [
          r.date,
          r.taxYear,
          r.merchant,
          Data.getCategory(r.category).name,
          r.currency,
          Number(r.amount).toFixed(2),
          statusLabel(r.status),
          r.attachment?.name || "",
          r.note || "",
        ]
          .map(csvCell)
          .join(",")
      );
    }

    downloadFile(`mindkeep-tax-${state.activeTaxYear}.csv`, lines.join("\n"), "text/csv;charset=utf-8;");
    showToast(`Exported mindkeep-tax-${state.activeTaxYear}.csv`);
  }

  function exportJson() {
    const safeBackup = { ...state };
    delete safeBackup.geminiApiKey;
    downloadFile(
      `mindkeep-backup-${Data.todayIso()}.json`,
      JSON.stringify(safeBackup, null, 2),
      "application/json"
    );
    showToast("Downloaded JSON backup");
  }

  /* ------------------------------------------------------------------------
     Voice Dictation
     ------------------------------------------------------------------------ */

  function toggleVoice() {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      els.chatInput.focus();
      showToast("Voice dictation isn't supported in this browser — type or attach a photo");
      return;
    }

    if (isListening && recognition) {
      recognition.stop();
      return;
    }

    recognition = new SpeechRec();
    recognition.lang = "en-US";
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => {
      isListening = true;
      els.micBtn.classList.add("is-listening");
      showToast("Listening… describe your receipt");
    };
    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript || "";
      if (transcript) {
        els.chatInput.value = (els.chatInput.value ? els.chatInput.value + " " : "") + transcript;
        autoResizeTextarea();
        updateComposerButtonState();
      }
    };
    recognition.onerror = () => {
      showToast("Could not capture voice note");
    };
    recognition.onend = () => {
      isListening = false;
      els.micBtn.classList.remove("is-listening");
    };
    recognition.start();
  }

  /* ------------------------------------------------------------------------
     Populate Select Options & Bind Events
     ------------------------------------------------------------------------ */

  function populateCategorySelect() {
    els.entryCategory.innerHTML = Data.CATEGORIES.map(
      (c) => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.name)}</option>`
    ).join("");
  }

  function bindEvents() {
    // Segmented control
    els.tabChat.addEventListener("click", () => switchView("chat"));
    els.tabOverview.addEventListener("click", () => switchView("overview"));

    // Header actions
    els.profileBtn.addEventListener("click", openProfileModal);
    els.vaultBtn.addEventListener("click", openVault);
    els.closeVaultBtn.addEventListener("click", closeVault);
    els.vaultBackdrop.addEventListener("click", closeVault);
    els.vaultSearchInput.addEventListener("input", renderVault);

    // Quick chips in empty chat
    els.chatEmpty.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-action], [data-prompt]");
      if (!btn) return;
      if (btn.dataset.action === "upload") {
        els.fileInput.click();
      } else if (btn.dataset.prompt) {
        els.chatInput.value = btn.dataset.prompt;
        autoResizeTextarea();
        updateComposerButtonState();
        handleSend();
      }
    });

    // Composer input
    let justSubmittedUntil = 0;
    els.chatInput.addEventListener("input", () => {
      if (Date.now() < justSubmittedUntil && els.chatInput.value.trim() === "" && els.chatInput.value.length > 0) {
        els.chatInput.value = "";
      }
      autoResizeTextarea();
      updateComposerButtonState();
    });
    els.chatInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        justSubmittedUntil = Date.now() + 200;
        handleSend();
      }
    });

    // Composer menus
    els.attachBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      const willOpen = els.attachMenu.classList.contains("is-hidden");
      closeAllMenus();
      els.attachMenu.classList.toggle("is-hidden", !willOpen);
      els.attachBtn.setAttribute("aria-expanded", String(willOpen));
    });
    els.yearPillBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      const willOpen = els.yearMenu.classList.contains("is-hidden");
      closeAllMenus();
      els.yearMenu.classList.toggle("is-hidden", !willOpen);
      els.yearPillBtn.setAttribute("aria-expanded", String(willOpen));
    });
    els.yearMenu.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-year]");
      if (!btn) return;
      state.activeTaxYear = btn.dataset.year;
      persist();
      closeAllMenus();
      if (activeView === "overview") renderOverview();
      showToast(`Switched to ${state.activeTaxYear} tax year`);
    });

    els.menuUploadFile.addEventListener("click", () => {
      closeAllMenus();
      els.fileInput.click();
    });
    els.menuTakePhoto.addEventListener("click", () => {
      closeAllMenus();
      els.cameraInput.click();
    });
    els.menuManualEntry.addEventListener("click", () => {
      closeAllMenus();
      openReceiptModal();
    });

    els.scanBtn.addEventListener("click", () => els.cameraInput.click());
    els.micBtn.addEventListener("click", toggleVoice);
    els.primaryActionBtn.addEventListener("click", handleSend);

    els.fileInput.addEventListener("change", (e) => {
      queueFiles(e.target.files);
      e.target.value = "";
    });
    els.cameraInput.addEventListener("change", (e) => {
      queueFiles(e.target.files);
      e.target.value = "";
    });

    // Remove pending attachment
    els.pendingAttachments.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-remove-att]");
      if (!btn) return;
      const id = btn.dataset.removeAtt;
      pendingAttachments = pendingAttachments.filter((a) => a.id !== id);
      renderPendingAttachments();
      updateComposerButtonState();
    });

    // Drag & drop across chat view
    let dragCounter = 0;
    els.chatView.addEventListener("dragenter", (e) => {
      e.preventDefault();
      dragCounter += 1;
      els.dropOverlay.classList.add("is-visible");
    });
    els.chatView.addEventListener("dragleave", () => {
      dragCounter = Math.max(0, dragCounter - 1);
      if (dragCounter === 0) els.dropOverlay.classList.remove("is-visible");
    });
    els.chatView.addEventListener("dragover", (e) => e.preventDefault());
    els.chatView.addEventListener("drop", (e) => {
      e.preventDefault();
      dragCounter = 0;
      els.dropOverlay.classList.remove("is-visible");
      if (e.dataTransfer?.files?.length) queueFiles(e.dataTransfer.files);
    });

    // Overview interactions
    els.overviewAddBtn.addEventListener("click", () => openReceiptModal());
    els.exportCsvBtn.addEventListener("click", exportCsv);
    els.deductibleToggle.addEventListener("click", () => {
      overviewDeductibleOnly = !overviewDeductibleOnly;
      renderOverview();
    });
    els.currencyFilters.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-filter-cur]");
      if (!btn) return;
      overviewCurrencyFilter = btn.dataset.filterCur;
      renderOverview();
    });
    els.currencyTotalsGrid.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-select-cur]");
      if (!btn) return;
      const cur = btn.dataset.selectCur;
      overviewCurrencyFilter = overviewCurrencyFilter === cur ? "ALL" : cur;
      renderOverview();
    });
    els.categoriesWrapper.addEventListener("click", (e) => {
      const editBtn = e.target.closest("[data-edit-receipt]");
      if (editBtn) {
        const r = state.receipts.find((item) => item.id === editBtn.dataset.editReceipt);
        if (r) openReceiptModal(r);
        return;
      }
      const toggleBtn = e.target.closest("[data-toggle-cat]");
      if (!toggleBtn) return;
      const key = toggleBtn.dataset.toggleCat;
      if (openCategoryKeys.has(key)) {
        openCategoryKeys.delete(key);
      } else {
        openCategoryKeys.add(key);
      }
      renderOverview();
    });

    // Delegated clicks inside chat thread & vault
    document.addEventListener("click", (e) => {
      // Close floating menus on outside click
      if (!e.target.closest(".popover-anchor")) {
        closeAllMenus();
      }

      const previewEl = e.target.closest("[data-preview-src]");
      if (previewEl) {
        openLightbox(previewEl.dataset.previewSrc, previewEl.dataset.previewTitle);
        return;
      }

      const editBtn = e.target.closest("[data-edit-receipt]");
      if (editBtn && !e.target.closest("#categoriesWrapper")) {
        const r = state.receipts.find((item) => item.id === editBtn.dataset.editReceipt);
        if (r) openReceiptModal(r);
        return;
      }

      const delBtn = e.target.closest("[data-delete-receipt]");
      if (delBtn) {
        const id = delBtn.dataset.deleteReceipt;
        state.receipts = state.receipts.filter((item) => item.id !== id);
        persist();
        renderChat();
        if (activeView === "overview") renderOverview();
        showToast("Receipt removed");
        return;
      }

      const statusBtn = e.target.closest("[data-toggle-status]");
      if (statusBtn) {
        const r = state.receipts.find((item) => item.id === statusBtn.dataset.toggleStatus);
        if (r) {
          r.status = nextStatus(r.status);
          persist();
          renderChat();
          if (activeView === "overview") renderOverview();
        }
        return;
      }

      const gotoOverview = e.target.closest("[data-goto-overview]");
      if (gotoOverview) {
        overviewCurrencyFilter = gotoOverview.dataset.gotoOverview || "ALL";
        switchView("overview");
      }
    });

    // Receipt modal
    els.closeReceiptModal.addEventListener("click", closeReceiptModal);
    els.cancelReceiptModal.addEventListener("click", closeReceiptModal);
    els.receiptModalBackdrop.addEventListener("click", (e) => {
      if (e.target === els.receiptModalBackdrop) closeReceiptModal();
    });

    els.modalFileInput.addEventListener("change", async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      modalAttachment = await readFileAsAttachment(file);
      renderModalAttachmentPreview();
      e.target.value = "";
    });

    els.receiptForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const id = els.entryId.value;
      const amount = Number.parseFloat(els.entryAmount.value);
      if (!Number.isFinite(amount) || amount <= 0) {
        showToast("Please enter a valid positive amount");
        els.entryAmount.focus();
        return;
      }

      const payload = {
        merchant: els.entryMerchant.value.trim() || "Tax receipt",
        amount,
        currency: els.entryCurrency.value,
        category: els.entryCategory.value,
        date: els.entryDate.value || Data.todayIso(),
        taxYear: els.entryTaxYear.value || state.activeTaxYear,
        status: els.entryStatus.value || "deductible",
        note: els.entryNote.value.trim(),
        attachment: modalAttachment,
      };

      if (id) {
        const idx = state.receipts.findIndex((r) => r.id === id);
        if (idx !== -1) {
          state.receipts[idx] = { ...state.receipts[idx], ...payload };
          showToast("Receipt updated");
        }
      } else {
        const created = {
          id: Data.createId("rcp"),
          ...payload,
          createdAt: Date.now(),
        };
        state.receipts.unshift(created);
        state.messages.push({
          id: Data.createId("msg"),
          role: "assistant",
          text: `Added to <strong>${escapeHtml(Data.getCategory(created.category).name)}</strong> (${escapeHtml(created.currency)}):`,
          receiptId: created.id,
          createdAt: Date.now(),
        });
        showToast(`Saved ${Data.formatMoney(created.amount, created.currency)}`);
      }

      persist();
      closeReceiptModal();
      renderChat();
      if (activeView === "overview") renderOverview();
      if (els.vaultDrawer.classList.contains("is-open")) renderVault();
    });

    els.deleteEntryBtn.addEventListener("click", () => {
      const id = els.entryId.value;
      if (!id) return;
      state.receipts = state.receipts.filter((r) => r.id !== id);
      persist();
      closeReceiptModal();
      renderChat();
      if (activeView === "overview") renderOverview();
      if (els.vaultDrawer.classList.contains("is-open")) renderVault();
      showToast("Receipt deleted");
    });

    // Profile / Settings modal
    els.closeProfileModal.addEventListener("click", closeProfileModal);
    els.profileModalBackdrop.addEventListener("click", (e) => {
      if (e.target === els.profileModalBackdrop) closeProfileModal();
    });
    els.profileNameInput.addEventListener("input", () => {
      state.profileName = els.profileNameInput.value.trim() || "A";
      persist();
    });
    els.defaultCurrencySelect.addEventListener("change", () => {
      state.defaultCurrency = els.defaultCurrencySelect.value;
      persist();
      showToast(`Default currency set to ${state.defaultCurrency}`);
    });
    els.geminiApiKeyInput.addEventListener("input", () => {
      state.geminiApiKey = els.geminiApiKeyInput.value.trim();
      updateGeminiStatusPill();
      persist();
    });
    els.geminiModelSelect.addEventListener("change", () => {
      state.geminiModel = els.geminiModelSelect.value;
      persist();
      showToast(`Gemini model set to ${state.geminiModel}`);
    });
    els.clearGeminiKeyBtn.addEventListener("click", () => {
      state.geminiApiKey = "";
      els.geminiApiKeyInput.value = "";
      updateGeminiStatusPill();
      persist();
      showToast("Gemini API key cleared");
    });
    els.exportJsonBtn.addEventListener("click", exportJson);
    els.clearChatBtn.addEventListener("click", () => {
      state.messages = [];
      persist();
      renderChat();
      closeProfileModal();
      showToast("Chat history cleared");
    });
    els.resetSampleBtn.addEventListener("click", () => {
      state.receipts = Data.createSampleReceipts();
      state.messages = [];
      overviewCurrencyFilter = "ALL";
      persist();
      renderChat();
      if (activeView === "overview") renderOverview();
      closeProfileModal();
      showToast("Sample tax receipts restored");
    });
    els.clearAllDataBtn.addEventListener("click", () => {
      state.receipts = [];
      state.messages = [];
      overviewCurrencyFilter = "ALL";
      persist();
      renderChat();
      if (activeView === "overview") renderOverview();
      closeProfileModal();
      showToast("All receipts deleted");
    });

    // Lightbox
    els.closeLightboxBtn.addEventListener("click", closeLightbox);
    els.lightboxBackdrop.addEventListener("click", (e) => {
      if (e.target === els.lightboxBackdrop) closeLightbox();
    });

    // Keyboard shortcuts
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        closeAllMenus();
        closeLightbox();
        closeReceiptModal();
        closeProfileModal();
        if (els.vaultDrawer.classList.contains("is-open")) closeVault();
      }
    });
  }

  /* ------------------------------------------------------------------------
     Init
     ------------------------------------------------------------------------ */

  function init() {
    populateCategorySelect();
    updateHeaderBadges();
    renderChat();
    updateComposerButtonState();
    bindEvents();
  }

  init();
})();
