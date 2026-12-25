/* ==========================================================================
   Mindkeep — Main Application Controller
   ========================================================================== */

(function () {
  const Data = window.MindkeepData;
  const Parser = window.MindkeepParser;
  const Gemini = window.MindkeepGemini;
  const Files = window.MindkeepFiles;
  const DatePicker = window.MindkeepDatePicker;

  const state = Data.loadState();
  let activeView = "chat";
  let overviewCurrencyFilter = "ALL";
  let overviewDeductibleOnly = false;
  let activeViewerReceiptId = null;
  let activeOverviewDrawer = null;
  let activeViewerBlobUrl = null;
  let activeViewerDownload = null;
  const nowDt = new Date();
  let calendarYear = nowDt.getFullYear();
  let calendarMonth = nowDt.getMonth();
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
    tabDays: $("tabDays"),
    chatView: $("chatView"),
    overviewView: $("overviewView"),
    daysView: $("daysView"),

    daysSubtitle: $("daysSubtitle"),
    logRangeBtn: $("logRangeBtn"),
    exportDaysCsvBtn: $("exportDaysCsvBtn"),
    daysSummaryGrid: $("daysSummaryGrid"),
    daysRatioCard: $("daysRatioCard"),
    calPrevBtn: $("calPrevBtn"),
    calNextBtn: $("calNextBtn"),
    calMonthTitle: $("calMonthTitle"),
    calGrid: $("calGrid"),

    dayRangeModalBackdrop: $("dayRangeModalBackdrop"),
    closeDayRangeModal: $("closeDayRangeModal"),
    cancelDayRangeBtn: $("cancelDayRangeBtn"),
    dayRangeForm: $("dayRangeForm"),
    rangeCountry: $("rangeCountry"),
    rangeStart: $("rangeStart"),
    rangeEnd: $("rangeEnd"),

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
    rolePillBtn: $("rolePillBtn"),
    rolePillDot: $("rolePillDot"),
    rolePillLabel: $("rolePillLabel"),
    roleMenu: $("roleMenu"),
    scanBtn: $("scanBtn"),
    micBtn: $("micBtn"),
    primaryActionBtn: $("primaryActionBtn"),
    fileInput: $("fileInput"),
    cameraInput: $("cameraInput"),

    overviewSubtitle: $("overviewSubtitle"),
    overviewAddBtn: $("overviewAddBtn"),
    exportCsvBtn: $("exportCsvBtn"),
    overviewTopGrid: $("overviewTopGrid"),
    overviewCountryGrid: $("overviewCountryGrid"),
    overviewOtherNote: $("overviewOtherNote"),
    overviewDrawerBackdrop: $("overviewDrawerBackdrop"),
    overviewDrawer: $("overviewDrawer"),
    overviewDrawerTitle: $("overviewDrawerTitle"),
    overviewDrawerSub: $("overviewDrawerSub"),
    closeOverviewDrawerBtn: $("closeOverviewDrawerBtn"),
    overviewDrawerBody: $("overviewDrawerBody"),
    payslipFileInput: $("payslipFileInput"),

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
    openPersonalizeBtn: $("openPersonalizeBtn"),
    personalizeStatusSub: $("personalizeStatusSub"),
    geminiStatusPill: $("geminiStatusPill"),
    geminiApiKeyInput: $("geminiApiKeyInput"),
    geminiModelSelect: $("geminiModelSelect"),
    clearGeminiKeyBtn: $("clearGeminiKeyBtn"),
    exportJsonBtn: $("exportJsonBtn"),
    clearChatBtn: $("clearChatBtn"),
    resetSampleBtn: $("resetSampleBtn"),
    clearAllDataBtn: $("clearAllDataBtn"),

    receiptViewerBackdrop: $("receiptViewerBackdrop"),
    viewerTitle: $("viewerTitle"),
    viewerSubtitle: $("viewerSubtitle"),
    viewerOpenTabBtn: $("viewerOpenTabBtn"),
    viewerDownloadBtn: $("viewerDownloadBtn"),
    closeViewerBtn: $("closeViewerBtn"),
    viewerBody: $("viewerBody"),
    viewerDeleteBtn: $("viewerDeleteBtn"),
    viewerEditBtn: $("viewerEditBtn"),
    viewerDoneBtn: $("viewerDoneBtn"),

    personalizeModalBackdrop: $("personalizeModalBackdrop"),
    closePersonalizeModal: $("closePersonalizeModal"),
    personalizeChatBody: $("personalizeChatBody"),
    personalizeInput: $("personalizeInput"),
    personalizeSendBtn: $("personalizeSendBtn"),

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

  let autoClearTimer = null;

  function hasPendingTravelSuggestions() {
    return state.messages.some(
      (m) => m.travelSuggestion && !m.travelSuggestion.added && !m.travelSuggestion.dismissed
    );
  }

  function cancelAutoClearChat() {
    if (autoClearTimer) {
      clearTimeout(autoClearTimer);
      autoClearTimer = null;
    }
  }

  function clearChatIfTasksDone(delayMs = 0, toastMessage = null) {
    cancelAutoClearChat();
    if (!state.messages.length || hasPendingTravelSuggestions()) return;

    const run = () => {
      autoClearTimer = null;
      if (!state.messages.length || hasPendingTravelSuggestions()) return;
      state.messages = [];
      persist();
      renderChat();
      if (toastMessage) showToast(toastMessage);
    };

    if (delayMs > 0) {
      autoClearTimer = setTimeout(run, delayMs);
    } else {
      run();
    }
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

    updateRoleUi();
  }

  function updateRoleUi() {
    if (!els.rolePillBtn || !els.roleMenu) return;
    const roleId = state.activeChatRole || "general";
    const role = Data.getChatRole ? Data.getChatRole(roleId) : { id: roleId, shortLabel: "Generell", placeholder: "Send en kvittering eller spør om noe..." };
    els.rolePillBtn.dataset.role = role.id;
    if (els.rolePillDot) els.rolePillDot.dataset.role = role.id;
    if (els.rolePillLabel) els.rolePillLabel.textContent = role.shortLabel;
    if (els.chatInput) els.chatInput.placeholder = role.placeholder;
    els.roleMenu.querySelectorAll("[data-chat-role]").forEach((btn) => {
      btn.classList.toggle("is-selected", btn.dataset.chatRole === role.id);
    });
  }

  function statusLabel(status) {
    if (status === "deductible") return "Fradragsberettiget";
    if (status === "review") return "Til vurdering";
    return "Ikke fradragsberettiget";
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
      showToast("Velg et bilde eller en PDF-fil");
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
    activeView = target === "overview" || target === "days" ? target : "chat";
    els.segmentedControl.setAttribute("data-active", activeView);

    const isChat = activeView === "chat";
    const isOverview = activeView === "overview";
    const isDays = activeView === "days";

    els.tabChat.classList.toggle("is-active", isChat);
    els.tabChat.setAttribute("aria-selected", String(isChat));
    els.tabOverview.classList.toggle("is-active", isOverview);
    els.tabOverview.setAttribute("aria-selected", String(isOverview));
    els.tabDays.classList.toggle("is-active", isDays);
    els.tabDays.setAttribute("aria-selected", String(isDays));

    els.chatView.classList.toggle("is-active", isChat);
    els.chatView.setAttribute("aria-hidden", String(!isChat));
    els.overviewView.classList.toggle("is-active", isOverview);
    els.overviewView.setAttribute("aria-hidden", String(!isOverview));
    els.daysView.classList.toggle("is-active", isDays);
    els.daysView.setAttribute("aria-hidden", String(!isDays));

    closeAllMenus();
    if (isOverview) {
      renderOverview();
    } else if (isDays) {
      renderDays();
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
    if (els.roleMenu) els.roleMenu.classList.add("is-hidden");
    if (els.rolePillBtn) els.rolePillBtn.setAttribute("aria-expanded", "false");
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
    els.geminiStatusPill.textContent = hasKey ? "Tilkoblet" : "Ikke satt";
    els.geminiStatusPill.classList.toggle("is-connected", hasKey);
  }

  function updatePersonalizeStatus() {
    if (!els.personalizeStatusSub) return;
    if (state.taxProfile?.ruleSummary) {
      els.personalizeStatusSub.textContent = state.taxProfile.ruleSummary;
    } else {
      els.personalizeStatusSub.textContent = "Sett din skatteregel og fordeling";
    }
  }

  function openProfileModal() {
    closeAllMenus();
    els.profileNameInput.value = state.profileName || "Alex";
    els.defaultCurrencySelect.value = state.defaultCurrency || "NOK";
    els.geminiApiKeyInput.value = state.geminiApiKey || "";
    els.geminiModelSelect.value = state.geminiModel || Gemini.DEFAULT_MODEL;
    updatePersonalizeStatus();
    updateGeminiStatusPill();
    els.profileModalBackdrop.classList.remove("is-hidden");
    els.profileModalBackdrop.setAttribute("aria-hidden", "false");
  }

  function closeProfileModal() {
    els.profileModalBackdrop.classList.add("is-hidden");
    els.profileModalBackdrop.setAttribute("aria-hidden", "true");
  }

  /* ------------------------------------------------------------------------
     Actual Receipt Viewer Modal (PDF / Image / Digital Sheet)
     ------------------------------------------------------------------------ */

  function cleanupViewerBlob() {
    if (activeViewerBlobUrl) {
      URL.revokeObjectURL(activeViewerBlobUrl);
      activeViewerBlobUrl = null;
    }
    activeViewerDownload = null;
  }

  function closeReceiptViewer() {
    cleanupViewerBlob();
    activeViewerReceiptId = null;
    els.receiptViewerBackdrop.classList.add("is-hidden");
    els.receiptViewerBackdrop.setAttribute("aria-hidden", "true");
    els.viewerBody.innerHTML = "";
  }

  async function openReceiptViewer(receiptId) {
    const r = state.receipts.find((item) => item.id === receiptId);
    if (!r) return;
    closeAllMenus();
    cancelAutoClearChat();
    cleanupViewerBlob();
    activeViewerReceiptId = r.id;

    const cat = Data.getCategory(r.category);
    els.viewerTitle.textContent = r.merchant || "Receipt";
    els.viewerSubtitle.textContent = `${Data.formatMoney(r.amount, r.currency)} · ${Data.formatDateShort(r.date)} · ${cat.name}`;
    els.viewerOpenTabBtn.classList.add("is-hidden");
    els.viewerDownloadBtn.classList.add("is-hidden");
    els.viewerBody.innerHTML = `<div class="vds-missing-file" style="padding:40px 20px;">Laster kvittering…</div>`;

    els.receiptViewerBackdrop.classList.remove("is-hidden");
    els.receiptViewerBackdrop.setAttribute("aria-hidden", "false");

    let stored = Files ? await Files.getFile(r.id) : null;
    // Ignore stale result if user already closed or switched receipts
    if (activeViewerReceiptId !== r.id) return;

    const fileName = stored?.name || r.attachment?.name || `${r.merchant || "receipt"}.pdf`;
    const fileType = stored?.type || r.attachment?.type || "";
    const dataUrl = stored?.dataUrl || r.attachment?.dataUrl || null;
    const rawBase64 = stored?.rawBase64 || null;

    if (fileType.startsWith("image/") && dataUrl) {
      els.viewerBody.innerHTML = `<img class="viewer-img" src="${dataUrl}" alt="${escapeHtml(r.merchant)}" />`;
      els.viewerDownloadBtn.classList.remove("is-hidden");
      activeViewerDownload = { url: dataUrl, name: fileName };
      els.viewerOpenTabBtn.classList.remove("is-hidden");
      return;
    }

    if ((fileType === "application/pdf" || /\.pdf$/i.test(fileName)) && rawBase64 && Files) {
      const blobUrl = Files.base64ToBlobUrl(rawBase64, "application/pdf");
      if (blobUrl) {
        activeViewerBlobUrl = blobUrl;
        activeViewerDownload = { url: blobUrl, name: fileName };
        els.viewerBody.innerHTML = `<iframe class="viewer-pdf-frame" src="${blobUrl}" title="${escapeHtml(fileName)}"></iframe>`;
        els.viewerOpenTabBtn.classList.remove("is-hidden");
        els.viewerDownloadBtn.classList.remove("is-hidden");
        return;
      }
    }

    // Digital receipt sheet fallback (for text-logged entries or sample receipts without stored binary)
    els.viewerBody.innerHTML = `
      <div class="viewer-digital-sheet">
        <div class="vds-amount-block">
          <span class="vds-label">Totalt betalt</span>
          <span class="vds-amount">${escapeHtml(Data.formatMoney(r.amount, r.currency))}</span>
        </div>
        <div class="vds-grid">
          <div class="vds-field">
            <span class="vds-label">Date</span>
            <span class="vds-val">${escapeHtml(Data.formatDateShort(r.date))}</span>
          </div>
          <div class="vds-field">
            <span class="vds-label">Skatteår</span>
            <span class="vds-val">${escapeHtml(r.taxYear)}</span>
          </div>
          <div class="vds-field">
            <span class="vds-label">Category</span>
            <span class="vds-val">${escapeHtml(cat.name)}</span>
          </div>
          <div class="vds-field">
            <span class="vds-label">Skattestatus</span>
            <span class="vds-val">${escapeHtml(statusLabel(r.status))}</span>
          </div>
        </div>
        ${r.note ? `<div class="vds-note-box">${escapeHtml(r.note)}</div>` : ""}
        <div class="vds-missing-file">
          ${
            r.attachment
              ? `File reference: <strong>${escapeHtml(r.attachment.name)}</strong> (no local binary stored for this sample/legacy entry). Click <strong>Edit details</strong> to attach the original file.`
              : `No image or PDF attached yet. Click <strong>Edit details</strong> to attach the original receipt.`
          }
        </div>
      </div>
    `;
  }

  /* ------------------------------------------------------------------------
     Personalize AI Tax Rule Chat Modal
     ------------------------------------------------------------------------ */

  const PERSONALIZE_EXAMPLE =
    "Jeg bor i Danmark, har norsk arbeidsgiver og trenger oversikt og sporing av regningene mine til skattedokumentasjon. Jeg er 70 % i Danmark og 30 % i Norge.";

  function renderPersonalizeChat() {
    const msgs = Array.isArray(state.personalizeMessages) ? state.personalizeMessages : [];
    const introHtml = `
      <div class="personalize-intro">
        <p>Beskriv skattesituasjonen og målet ditt. Mindkeep lagrer regelen din og tilpasser skatterapporten for <strong>skat.dk</strong> og <strong>skatteetaten.no</strong>.</p>
        <button type="button" class="personalize-example-chip" data-personalize-example="1">
          "${escapeHtml(PERSONALIZE_EXAMPLE)}"
        </button>
      </div>
    `;

    const msgsHtml = msgs
      .map((m) => {
        if (m.role === "user") {
          return `
            <div class="msg-row is-user">
              <div class="msg-bubble-user">${escapeHtml(m.text)}</div>
            </div>
          `;
        }
        if (m.thinking) {
          return `
            <div class="msg-row is-assistant">
              <div class="msg-thinking">
                <span class="thinking-dot" aria-hidden="true"></span>
                <span>${escapeHtml(m.text)}</span>
              </div>
            </div>
          `;
        }
        let planHtml = "";
        if (m.plan) {
          const dkList = (m.plan.dkReportItems || [])
            .map((it) => `<li><strong>${escapeHtml(it.title)}</strong> (${escapeHtml(it.where)}): ${escapeHtml(it.detail)}</li>`)
            .join("");
          const noList = (m.plan.noReportItems || [])
            .map((it) => `<li><strong>${escapeHtml(it.title)}</strong> (${escapeHtml(it.where)}): ${escapeHtml(it.detail)}</li>`)
            .join("");
          planHtml = `
            <div class="personalize-plan-card">
              <div class="personalize-plan-head">
                <span class="ai-badge">${Data.iconSvg("sparkles", "ui-icon-xs")} Aktiv regel</span>
                <span class="summary-count">${escapeHtml(m.plan.ruleSummary)}</span>
              </div>
              ${dkList ? `<div class="personalize-plan-group"><h4>Danmark — skat.dk</h4><ul class="personalize-plan-list">${dkList}</ul></div>` : ""}
              ${noList ? `<div class="personalize-plan-group"><h4>Norge — skatteetaten.no</h4><ul class="personalize-plan-list">${noList}</ul></div>` : ""}
            </div>
          `;
        }
        return `
          <div class="msg-row is-assistant">
            ${m.text ? `<div class="msg-assistant-text">${escapeHtml(m.text)}</div>` : ""}
            ${planHtml}
          </div>
        `;
      })
      .join("");

    els.personalizeChatBody.innerHTML = msgs.length ? msgsHtml : introHtml;
    requestAnimationFrame(() => {
      els.personalizeChatBody.scrollTop = els.personalizeChatBody.scrollHeight;
    });
  }

  function openPersonalizeModal() {
    closeProfileModal();
    closeAllMenus();
    renderPersonalizeChat();
    els.personalizeModalBackdrop.classList.remove("is-hidden");
    els.personalizeModalBackdrop.setAttribute("aria-hidden", "false");
    setTimeout(() => els.personalizeInput.focus(), 60);
  }

  function closePersonalizeModal() {
    els.personalizeModalBackdrop.classList.add("is-hidden");
    els.personalizeModalBackdrop.setAttribute("aria-hidden", "true");
  }

  async function handlePersonalizeSend() {
    const goalText = (els.personalizeInput.value || "").trim();
    if (!goalText) return;
    if (!Array.isArray(state.personalizeMessages)) state.personalizeMessages = [];

    els.personalizeInput.value = "";
    state.personalizeMessages.push({
      id: Data.createId("pmsg"),
      role: "user",
      text: goalText,
      createdAt: Date.now(),
    });
    const thinkId = Data.createId("pthink");
    state.personalizeMessages.push({
      id: thinkId,
      role: "assistant",
      thinking: true,
      text: (state.geminiApiKey || "").trim() ? "Lager skatteregel med Gemini…" : "Lagrer regel…",
      createdAt: Date.now(),
    });
    renderPersonalizeChat();

    try {
      const plan = await Gemini.personalize({
        apiKey: state.geminiApiKey || "",
        model: state.geminiModel || Gemini.DEFAULT_MODEL,
        goalText,
        receipts: state.receipts,
        dataHelper: Data,
        activeTaxYear: state.activeTaxYear,
      });

      state.personalizeMessages = state.personalizeMessages.filter((m) => m.id !== thinkId);
      state.taxProfile = {
        ...plan,
        updatedAt: Date.now(),
      };
      state.personalizeMessages.push({
        id: Data.createId("pmsg"),
        role: "assistant",
        text: plan.reply,
        plan,
        createdAt: Date.now(),
      });
      persist();
      updatePersonalizeStatus();
      renderPersonalizeChat();
      if (activeView === "overview") renderOverview();
      showToast("Skatteregel lagret");
    } catch (err) {
      state.personalizeMessages = state.personalizeMessages.filter((m) => m.id !== thinkId);
      const fallback = Gemini.buildLocalTaxPlan(goalText);
      state.taxProfile = { ...fallback, updatedAt: Date.now() };
      state.personalizeMessages.push({
        id: Data.createId("pmsg"),
        role: "assistant",
        text: `Saved your rule using built-in skat.dk & skatteetaten.no guidance (${err.message}).`,
        plan: fallback,
        createdAt: Date.now(),
      });
      persist();
      updatePersonalizeStatus();
      renderPersonalizeChat();
      if (activeView === "overview") renderOverview();
    }
  }

  function renderModalAttachmentPreview() {
    if (!modalAttachment) {
      els.modalAttachmentPreview.classList.add("is-hidden");
      els.modalAttachmentPreview.innerHTML = "";
      els.modalFileLabel.textContent = "Legg ved bilde eller PDF";
      return;
    }
    els.modalAttachmentPreview.classList.remove("is-hidden");
    els.modalFileLabel.textContent = "Bytt vedlagt fil";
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
      <button type="button" class="icon-action-btn is-danger" id="removeModalAttachmentBtn" aria-label="Fjern vedlegg" title="Fjern vedlegg">${Data.iconSvg("x", "ui-icon-sm")}</button>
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
    cancelAutoClearChat();
    if (existing) {
      els.receiptModalTitle.textContent = "Rediger kvittering";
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
      els.receiptModalTitle.textContent = "Legg til kvittering";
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

    if (DatePicker) DatePicker.refresh(els.entryDate);
    renderModalAttachmentPreview();
    els.receiptModalBackdrop.classList.remove("is-hidden");
    els.receiptModalBackdrop.setAttribute("aria-hidden", "false");
    setTimeout(() => els.entryMerchant.focus(), 60);
  }

  function closeReceiptModal() {
    if (DatePicker) DatePicker.close();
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
      <div class="chat-receipt-card is-interactive" data-receipt-card="${escapeHtml(receipt.id)}" data-view-receipt="${escapeHtml(receipt.id)}" title="Åpne kvittering">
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
            title="Trykk for å endre skattestatus"
          >${statusLabel(receipt.status)}</button>
          ${receipt.parsedBy === "gemini" ? `<span class="ai-badge">${Data.iconSvg("sparkles", "ui-icon-xs")} Lest av Gemini</span>` : ""}
        </div>
        <div class="receipt-card-actions">
          <div class="card-action-group">
            <button type="button" class="icon-action-btn" data-edit-receipt="${escapeHtml(receipt.id)}" aria-label="Rediger kvittering" title="Rediger">
              ${Data.iconSvg("pencil", "ui-icon-sm")}
            </button>
            <button type="button" class="icon-action-btn is-danger" data-delete-receipt="${escapeHtml(receipt.id)}" aria-label="Fjern kvittering" title="Fjern">
              ${Data.iconSvg("trash-2", "ui-icon-sm")}
            </button>
          </div>
          <button type="button" class="icon-action-btn is-accent" data-goto-overview="${escapeHtml(receipt.currency)}" aria-label="Åpne i Oversikt" title="Åpne i Oversikt">
            ${Data.iconSvg("arrow-right", "ui-icon-sm")}
          </button>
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
          <p class="msg-assistant-text" style="padding:0">Fant ingen kvitteringer for ${escapeHtml(state.activeTaxYear)}.</p>
        </div>
      `;
    }
    return `
      <div class="chat-summary-card is-interactive" data-goto-overview="ALL" title="Åpne Oversikt">
        <div class="summary-card-head">
          <span>${escapeHtml(summary.title)}</span>
          <span>Delt per valuta</span>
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
          <span class="summary-count">Valutaer slås aldri sammen</span>
          <span class="icon-action-btn is-accent" aria-hidden="true">${Data.iconSvg("arrow-right", "ui-icon-sm")}</span>
        </div>
      </div>
    `;
  }

  function renderPayslipCardHtml(p) {
    const pct = p.gross > 0 ? Math.round((p.taxWithheld / p.gross) * 1000) / 10 : 0;
    return `
      <div class="chat-payslip-card is-interactive" data-goto-overview="ALL" title="Åpne Lønnsslipper i Oversikt">
        <div class="receipt-card-top">
          <div class="receipt-thumb-icon" aria-hidden="true">${Data.iconSvg("file-text", "ui-icon-lg")}</div>
          <div class="receipt-main">
            <h3 class="receipt-merchant">${escapeHtml(p.employer || "Arbeidsgiver")}</h3>
            <div class="receipt-meta-line">
              <span>Lønnsslipp</span>
              <span>·</span>
              <span>${escapeHtml(p.period || p.date || p.taxYear)}</span>
              ${p.attachment ? `<span>· ${escapeHtml(p.attachment.name)}</span>` : ""}
            </div>
          </div>
          <div class="receipt-amount-col">
            <div class="receipt-amount">${escapeHtml(Data.formatMoney(p.gross, p.currency))}</div>
            <div class="payslip-card-sub">Brutto</div>
          </div>
        </div>
        <div class="payslip-stats-row">
          <div class="payslip-stat">
            <span class="payslip-stat-label">Skatt trukket</span>
            <span class="payslip-stat-val">${escapeHtml(Data.formatMoney(p.taxWithheld, p.currency))} <span class="payslip-pct">(${pct}%)</span></span>
          </div>
          <div class="payslip-stat">
            <span class="payslip-stat-label">Utbetalt</span>
            <span class="payslip-stat-val">${escapeHtml(Data.formatMoney(p.net, p.currency))}</span>
          </div>
        </div>
        <div class="receipt-card-tags">
          <span class="cur-badge" data-cur="${escapeHtml(p.currency)}">${escapeHtml(p.currency)}</span>
          ${p.parsedBy === "gemini" ? `<span class="ai-badge">${Data.iconSvg("sparkles", "ui-icon-xs")} Lest av Gemini</span>` : ""}
          <button type="button" class="icon-action-btn is-danger" style="margin-left:auto" data-delete-payslip="${escapeHtml(p.id)}" aria-label="Fjern lønnsslipp" title="Fjern">
            ${Data.iconSvg("trash-2", "ui-icon-sm")}
          </button>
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
                <span>${escapeHtml(msg.text || "Leser med Gemini…")}</span>
              </div>
            </div>
          `;
        }

        // Assistant message
        let extra = "";
        if (msg.payslipId) {
          const p = (state.payslips || []).find((item) => item.id === msg.payslipId);
          if (p) {
            extra = renderPayslipCardHtml(p);
          } else {
            extra = `<div class="msg-assistant-text" style="font-style:italic;color:var(--text-muted)">Lønnsslipp fjernet.</div>`;
          }
        } else if (msg.receiptId) {
          const r = state.receipts.find((item) => item.id === msg.receiptId);
          if (r) {
            extra = renderReceiptCardHtml(r);
          } else {
            extra = `<div class="msg-assistant-text" style="font-style:italic;color:var(--text-muted)">Receipt removed.</div>`;
          }
        } else if (msg.summary) {
          extra = renderSummaryCardHtml(msg.summary);
        }

        let suggestHtml = "";
        if (msg.travelSuggestion && !msg.travelSuggestion.dismissed) {
          const s = msg.travelSuggestion;
          const days = Data.expandDateRange(s.startDate, s.endDate);
          const meta = Data.COUNTRY_META[s.country] || Data.COUNTRY_META.OTHER;
          const dateLabel =
            s.startDate === s.endDate
              ? Data.formatDateShort(s.startDate)
              : `${Data.formatDateShort(s.startDate)} – ${Data.formatDateShort(s.endDate)}`;
          const countLabel = `${days.length} ${days.length === 1 ? "dag" : "dager"}`;
          suggestHtml = `
            <div class="travel-suggest-card">
              <div class="travel-suggest-left">
                <span class="travel-suggest-icon" aria-hidden="true">${Data.iconSvg("map-pin", "ui-icon-md")}</span>
                <div class="travel-suggest-copy">
                  <span class="travel-suggest-title">Legg til arbeidssted: ${escapeHtml(meta.name)}</span>
                  <span class="travel-suggest-sub">${escapeHtml(dateLabel)} · ${escapeHtml(countLabel)}</span>
                </div>
              </div>
              <div class="travel-suggest-actions">
                ${
                  s.added
                    ? `<button type="button" class="btn-pill-sm is-added" data-goto-days="1">${Data.iconSvg("check", "ui-icon-xs")} Lagt til</button>`
                    : `<button type="button" class="btn-pill-sm" data-apply-travel="${escapeHtml(msg.id)}">${Data.iconSvg("calendar-days", "ui-icon-xs")} Legg til dager</button>
                       <button type="button" class="icon-action-btn" data-dismiss-travel="${escapeHtml(msg.id)}" aria-label="Avvis forslag" title="Avvis">${Data.iconSvg("x", "ui-icon-sm")}</button>`
                }
              </div>
            </div>
          `;
        }

        const sourcesHtml = Array.isArray(msg.sources) && msg.sources.length
          ? `<div class="msg-sources">${msg.sources
              .map(
                (src) =>
                  `<a class="msg-source-link" href="${escapeHtml(src.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(src.label)}${Data.iconSvg("external-link", "ui-icon-xs")}</a>`
              )
              .join("")}</div>`
          : "";

        const roleTagHtml =
          msg.chatRole === "skat" || msg.chatRole === "skatteetaten"
            ? `<div class="msg-role-tag" data-role="${escapeHtml(msg.chatRole)}"><span class="role-dot" data-role="${escapeHtml(msg.chatRole)}" aria-hidden="true"></span><span>${msg.chatRole === "skat" ? "skat.dk" : "skatteetaten.no"}</span></div>`
            : "";

        return `
          <div class="msg-row is-assistant">
            ${roleTagHtml}
            ${msg.text ? `<div class="msg-assistant-text">${msg.text}</div>` : ""}
            ${sourcesHtml}
            ${extra}
            ${suggestHtml}
          </div>
        `;
      })
      .join("");
  }

  async function handleSend() {
    cancelAutoClearChat();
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
          : "Tenker med Gemini…",
        createdAt: Date.now(),
      });
      renderChat();
      scrollChatToBottom();

      try {
        const chatHistory = state.messages
          .filter((m) => !m.thinking && m.id !== thinkingId)
          .slice(0, -1)
          .slice(-10)
          .map((m) => ({
            role: m.role,
            text: String(m.text || "").replace(/<[^>]*>/g, "").trim(),
          }))
          .filter((m) => m.text);

        const result = await Gemini.analyze({
          apiKey,
          model: state.geminiModel || Gemini.DEFAULT_MODEL,
          text,
          attachments,
          history: chatHistory,
          context: {
            categories: Data.CATEGORIES,
            activeTaxYear: state.activeTaxYear,
            defaultCurrency: state.defaultCurrency,
            today: Data.todayIso(),
            summaryText: Gemini.buildVaultSummaryText(state.receipts, Data),
            payslipsSummary: Gemini.buildPayslipsSummaryText(state.payslips, Data, state.activeTaxYear),
            taxRule: state.taxProfile?.savedRuleText || "",
            daysSummary: Gemini.buildDaysSummaryText(state.countryDays, state.activeTaxYear),
            chatRole: state.activeChatRole || "general",
          },
        });

        // Remove transient thinking bubble
        state.messages = state.messages.filter((m) => m.id !== thinkingId);

        let completedReceiptTask = false;
        if (result.intent === "payslip" && Array.isArray(result.payslips) && result.payslips.length > 0) {
          if (!Array.isArray(state.payslips)) state.payslips = [];
          const yrCounts = {};
          for (let idx = 0; idx < result.payslips.length; idx++) {
            const extracted = result.payslips[idx];
            const linkedAtt = attachments[idx] || (attachments.length === 1 ? attachments[0] : null);
            const derivedYear = /^\d{4}/.test(extracted.period || "")
              ? extracted.period.slice(0, 4)
              : /^\d{4}/.test(extracted.date || "")
              ? extracted.date.slice(0, 4)
              : extracted.taxYear || state.activeTaxYear;
            const payslip = {
              id: Data.createId("psl"),
              ...extracted,
              taxYear: ["2024", "2025", "2026"].includes(derivedYear) ? derivedYear : extracted.taxYear || state.activeTaxYear,
              attachment: linkedAtt ? { name: linkedAtt.name, type: linkedAtt.type, dataUrl: linkedAtt.dataUrl } : null,
              createdAt: Date.now() + idx,
            };
            const savedSlip = upsertPayslip(payslip, linkedAtt);
            yrCounts[savedSlip.taxYear] = (yrCounts[savedSlip.taxYear] || 0) + 1;
            state.messages.push({
              id: Data.createId("msg"),
              role: "assistant",
              text: idx === 0 ? escapeHtml(result.reply) : "",
              payslipId: savedSlip.id,
              createdAt: Date.now() + idx + 1,
            });
          }
          const breakdown = Object.entries(yrCounts)
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([y, c]) => `${y}: ${c}`)
            .join(" · ");
          showToast(
            result.payslips.length === 1
              ? `Lønnsslipp lagret (${result.payslips[0].period})`
              : `${result.payslips.length} lønnsslipper lagret (${breakdown})`
          );
        } else if (result.intent === "receipt" && result.receipts.length > 0) {
          completedReceiptTask = true;
          for (let idx = 0; idx < result.receipts.length; idx++) {
            const extracted = result.receipts[idx];
            const linkedAtt = attachments[idx] || (attachments.length === 1 ? attachments[0] : null);
            const { suggestedWorkDays, ...receiptFields } = extracted;
            const receipt = {
              id: Data.createId("rcp"),
              ...receiptFields,
              attachment: linkedAtt ? { name: linkedAtt.name, type: linkedAtt.type, dataUrl: linkedAtt.dataUrl } : null,
              createdAt: Date.now() + idx,
            };
            if (linkedAtt && Files) {
              Files.saveFile(receipt.id, linkedAtt);
            }
            state.receipts.unshift(receipt);
            state.messages.push({
              id: Data.createId("msg"),
              role: "assistant",
              text: idx === 0 ? escapeHtml(result.reply) : "",
              receiptId: receipt.id,
              travelSuggestion: suggestedWorkDays ? { ...suggestedWorkDays, added: false, dismissed: false } : null,
              createdAt: Date.now() + idx + 1,
            });
          }
          showToast(
            result.receipts.length === 1
              ? `Gemini saved ${Data.formatMoney(result.receipts[0].amount, result.receipts[0].currency)}`
              : `Gemini saved ${result.receipts.length} receipts`
          );
        } else {
          const activeRole = state.activeChatRole || "general";
          const replyText = result.reply || "";
          const geminiSources = [];
          if (
            activeRole === "skat" ||
            (activeRole === "general" && /skat\.dk|04\.012|rubrik|tastselv|rejsefradrag|kørselsfradrag|velgørenhed/i.test(replyText))
          ) {
            geminiSources.push({ label: "skat.dk", url: "https://skat.dk/en-us/individuals/cross-border-tax-matters" });
          }
          if (
            activeRole === "skatteetaten" ||
            (activeRole === "general" && /skatteetaten|skattemeldingen|minstefradrag|fagforeningsfradrag|gavefradrag|pendler/i.test(replyText))
          ) {
            geminiSources.push({ label: "skatteetaten.no", url: "https://www.skatteetaten.no/en/person/taxes/" });
          }
          state.messages.push({
            id: Data.createId("msg"),
            role: "assistant",
            chatRole: activeRole,
            text: escapeHtml(replyText),
            sources: geminiSources.length ? geminiSources : undefined,
            createdAt: Date.now(),
          });
        }

        persist();
        renderChat();
        scrollChatToBottom();
        if (activeView === "overview") renderOverview();
        if (completedReceiptTask) {
          clearChatIfTasksDone(2500, "Utlegg lagret · Chat tømt");
        }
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
      let anyNeedsAmount = false;
      attachments.forEach((att, idx) => {
        const parsed = Parser.parseMessage(idx === 0 ? text : "", att, state.defaultCurrency, state.activeTaxYear);
        if (parsed.needsAmount) anyNeedsAmount = true;
        const { suggestedWorkDays, ...draftFields } = parsed.draft;
        const receipt = {
          id: Data.createId("rcp"),
          ...draftFields,
          attachment: { name: att.name, type: att.type, dataUrl: att.dataUrl },
          createdAt: Date.now() + idx,
        };
        if (att && Files) {
          Files.saveFile(receipt.id, att);
        }
        state.receipts.unshift(receipt);
        const noteText = parsed.needsAmount
          ? `Saved <strong>${escapeHtml(att.name)}</strong> to ${escapeHtml(receipt.taxYear)}. Add the amount below so your totals stay accurate:`
          : `Saved to <strong>${escapeHtml(Data.getCategory(receipt.category).name)}</strong> (${escapeHtml(receipt.currency)}):`;

        state.messages.push({
          id: Data.createId("msg"),
          role: "assistant",
          text: noteText,
          receiptId: receipt.id,
          travelSuggestion: suggestedWorkDays ? { ...suggestedWorkDays, added: false, dismissed: false } : null,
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
      if (!anyNeedsAmount) {
        clearChatIfTasksDone(2500, "Utlegg lagret · Chat tømt");
      }
      return;
    }

    // Text-only message: receipt or query
    const result = Parser.parseMessage(text, null, state.defaultCurrency, state.activeTaxYear);
    let completedTextReceiptTask = false;

    if (result.type === "help") {
      state.messages.push({
        id: Data.createId("msg"),
        role: "assistant",
        text: `Last opp et bilde eller PDF her, skriv et utlegg som <strong>"Vy togbillett 420 NOK pendling"</strong>, eller spør om regler fra <strong>skat.dk</strong> og <strong>skatteetaten.no</strong> (f.eks. <em>"Hva er grensen for fagforeningsfradrag?"</em>).`,
        createdAt: Date.now(),
      });
    } else if (result.type === "tax_qa") {
      const activeRole = state.activeChatRole || "general";
      const qa = Parser.answerTaxQuestion(text, state.countryDays, state.activeTaxYear, activeRole);
      state.messages.push({
        id: Data.createId("msg"),
        role: "assistant",
        chatRole: activeRole,
        text: qa.html,
        sources: qa.sources,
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
      const { suggestedWorkDays, ...draftFields } = result.draft;
      const receipt = {
        id: Data.createId("rcp"),
        ...draftFields,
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
        travelSuggestion: suggestedWorkDays ? { ...suggestedWorkDays, added: false, dismissed: false } : null,
        createdAt: Date.now(),
      });
      if (result.needsAmount) {
        setTimeout(() => openReceiptModal(receipt), 220);
      } else {
        completedTextReceiptTask = true;
        showToast(`Saved ${Data.formatMoney(receipt.amount, receipt.currency)}`);
      }
    }

    persist();
    renderChat();
    scrollChatToBottom();
    if (activeView === "overview") renderOverview();
    if (completedTextReceiptTask) {
      clearChatIfTasksDone(2500, "Utlegg lagret · Chat tømt");
    }
  }

  /* ------------------------------------------------------------------------
     Overview Rendering (Clean 2x2 KPI Dashboard + Slide-Over Drawers)
     ------------------------------------------------------------------------ */

  function openOverviewDrawer(kind) {
    closeAllMenus();
    activeOverviewDrawer = kind;
    renderOverviewDrawer();
    els.overviewDrawerBackdrop.classList.remove("is-hidden");
    els.overviewDrawer.classList.add("is-open");
    els.overviewDrawer.setAttribute("aria-hidden", "false");
  }

  function closeOverviewDrawer() {
    activeOverviewDrawer = null;
    els.overviewDrawer.classList.remove("is-open");
    els.overviewDrawer.setAttribute("aria-hidden", "true");
    setTimeout(() => els.overviewDrawerBackdrop.classList.add("is-hidden"), 220);
  }

  function renderOverviewDrawer() {
    if (!activeOverviewDrawer || !els.overviewDrawerBody) return;
    if (activeOverviewDrawer === "payslips") renderPayslipsDrawerContent();
    else if (activeOverviewDrawer === "todo") renderTodoDrawerContent();
    else if (activeOverviewDrawer === "dk") renderCountryExpensesDrawerContent("DK");
    else if (activeOverviewDrawer === "no") renderCountryExpensesDrawerContent("NO");
  }

  function renderOverview() {
    if (!els.overviewTopGrid || !els.overviewCountryGrid) return;
    if (!Array.isArray(state.payslips)) state.payslips = [];
    if (!Array.isArray(state.todos)) state.todos = Data.createDefaultTodos ? Data.createDefaultTodos() : [];

    const year = state.activeTaxYear;
    const yearReceipts = state.receipts.filter((r) => r.taxYear === year);
    const yearPayslips = state.payslips.filter((p) => p.taxYear === year);
    const psGroups = Data.groupPayslipsByCurrency(yearPayslips);
    const counts = getCountryCountsForYear(year);

    els.overviewSubtitle.textContent = `${year} · Trykk på et kort for detaljer`;

    // 1. Lønnsslipper / Inntekt KPI Card
    const primaryPs = psGroups[0] || null;
    const psValueHtml = primaryPs
      ? `<div class="ov-kpi-val">${escapeHtml(Data.formatMoney(primaryPs.gross, primaryPs.currency))}</div>` +
        (psGroups.length > 1
          ? `<div class="ov-kpi-extra">${psGroups
              .slice(1)
              .map((g) => escapeHtml(Data.formatMoney(g.gross, g.currency)))
              .join(" · ")}</div>`
          : "")
      : `<div class="ov-kpi-val is-muted">Ingen ennå</div>`;

    const psFootHtml = primaryPs
      ? `<span>Skatt ${escapeHtml(Data.formatMoney(primaryPs.taxWithheld, primaryPs.currency))} (${primaryPs.effectiveTaxRate}%)</span><span>${yearPayslips.length} ${yearPayslips.length === 1 ? "fil" : "filer"}</span>`
      : `<span>Last opp PDF eller bilde</span><span>0 filer</span>`;

    // 2. To-do KPI Card
    const totalTodos = state.todos.length;
    const doneTodos = state.todos.filter((t) => t.done).length;
    const remainingTodos = Math.max(0, totalTodos - doneTodos);
    const todoPct = totalTodos > 0 ? Math.round((doneTodos / totalTodos) * 100) : 0;
    const nextTodo = state.todos.find((t) => !t.done);

    const todoValueText =
      totalTodos === 0
        ? "Ingen oppgaver"
        : remainingTodos === 0
        ? "Alt fullført"
        : `${remainingTodos} gjenstår`;

    els.overviewTopGrid.innerHTML = `
      <button type="button" class="ov-kpi-card" data-open-overview-drawer="payslips">
        <div class="ov-kpi-head">
          <span class="ov-kpi-label">Lønnsslipper / Inntekt</span>
          ${Data.iconSvg("chevron-right", "ui-icon-sm ov-chevron")}
        </div>
        ${psValueHtml}
        <div class="ov-kpi-foot">${psFootHtml}</div>
      </button>

      <button type="button" class="ov-kpi-card" data-open-overview-drawer="todo">
        <div class="ov-kpi-head">
          <span class="ov-kpi-label">To-do</span>
          ${Data.iconSvg("chevron-right", "ui-icon-sm ov-chevron")}
        </div>
        <div class="ov-kpi-val ${remainingTodos === 0 && totalTodos > 0 ? "is-done" : ""}">${escapeHtml(todoValueText)}</div>
        <div class="cat-bar-track" aria-hidden="true">
          <div class="cat-bar-fill" style="width: ${todoPct}%"></div>
        </div>
        <div class="ov-kpi-foot">
          <span class="ov-todo-preview">${escapeHtml(nextTodo ? nextTodo.text : "Legg til egne oppgaver")}</span>
          <span>${doneTodos}/${totalTodos}</span>
        </div>
      </button>
    `;

    // 3 & 4. DK and NO Summary Cards (ONLY total expenses + count + days logged)
    const dkReceipts = yearReceipts.filter((r) => r.currency === "DKK");
    const noReceipts = yearReceipts.filter((r) => r.currency === "NOK");
    const dkSum = dkReceipts.reduce((acc, r) => acc + (Number(r.amount) || 0), 0);
    const noSum = noReceipts.reduce((acc, r) => acc + (Number(r.amount) || 0), 0);

    els.overviewCountryGrid.innerHTML = `
      <button type="button" class="ov-country-card" data-open-overview-drawer="dk">
        <div class="ov-kpi-head">
          <span class="ov-country-brand">
            <span class="cur-badge" data-cur="DKK">DK</span>
            <span class="ov-country-name">Danmark</span>
          </span>
          ${Data.iconSvg("chevron-right", "ui-icon-sm ov-chevron")}
        </div>
        <div class="ov-kpi-val">${escapeHtml(Data.formatMoney(dkSum, "DKK"))}</div>
        <div class="ov-country-stats">
          <span><strong>${dkReceipts.length}</strong> ${dkReceipts.length === 1 ? "utlegg" : "utlegg"}</span>
          <span><strong>${counts.dk}</strong> ${counts.dk === 1 ? "dag" : "dager"} registrert</span>
        </div>
      </button>

      <button type="button" class="ov-country-card" data-open-overview-drawer="no">
        <div class="ov-kpi-head">
          <span class="ov-country-brand">
            <span class="cur-badge" data-cur="NOK">NO</span>
            <span class="ov-country-name">Norge</span>
          </span>
          ${Data.iconSvg("chevron-right", "ui-icon-sm ov-chevron")}
        </div>
        <div class="ov-kpi-val">${escapeHtml(Data.formatMoney(noSum, "NOK"))}</div>
        <div class="ov-country-stats">
          <span><strong>${noReceipts.length}</strong> ${noReceipts.length === 1 ? "utlegg" : "utlegg"}</span>
          <span><strong>${counts.no}</strong> ${counts.no === 1 ? "dag" : "dager"} registrert</span>
        </div>
      </button>
    `;

    const otherReceipts = yearReceipts.filter((r) => r.currency !== "DKK" && r.currency !== "NOK");
    if (els.overviewOtherNote) {
      els.overviewOtherNote.textContent = otherReceipts.length
        ? `${otherReceipts.length} øvrige utlegg i annen valuta ligger i kvitteringsarkivet oppe til høyre.`
        : "Beløp slås aldri sammen på tvers av valutaer. Trykk på et kort for detaljer.";
    }

    if (activeOverviewDrawer) {
      renderOverviewDrawer();
    }
  }

  function renderPayslipsDrawerContent() {
    if (!Array.isArray(state.payslips)) state.payslips = [];
    const yearPayslips = state.payslips.filter((p) => p.taxYear === state.activeTaxYear);
    const groups = Data.groupPayslipsByCurrency(yearPayslips);

    els.overviewDrawerTitle.textContent = `Lønnsslipper (${state.activeTaxYear})`;
    els.overviewDrawerSub.textContent = `${yearPayslips.length} ${yearPayslips.length === 1 ? "lønnsslipp" : "lønnsslipper"} registrert`;

    const allYearCounts = new Map();
    for (const p of state.payslips) {
      const y = String(p.taxYear || state.activeTaxYear);
      allYearCounts.set(y, (allYearCounts.get(y) || 0) + 1);
    }
    const availableYears = Array.from(allYearCounts.keys()).sort().reverse();
    if (!availableYears.includes(state.activeTaxYear)) availableYears.unshift(state.activeTaxYear);
    const yearPillsHtml =
      availableYears.length > 1
        ? `<div class="payslip-year-pills">${availableYears
            .map(
              (y) =>
                `<button type="button" class="currency-chip ${y === state.activeTaxYear ? "is-active" : ""}" data-switch-year="${escapeHtml(y)}">${escapeHtml(y)} (${allYearCounts.get(y) || 0})</button>`
            )
            .join("")}</div>`
        : "";

    const summaryCardsHtml = groups
      .map(
        (g) => `
      <div class="payslip-summary-card">
        <div class="ctc-head">
          <span class="cur-badge" data-cur="${escapeHtml(g.currency)}">${escapeHtml(g.currency)}</span>
          <span class="ctc-count">${g.count} ${g.count === 1 ? "lønnsslipp" : "lønnsslipper"}</span>
        </div>
        <div class="payslip-metrics drawer-metrics">
          <div class="payslip-metric">
            <span class="payslip-stat-label">Brutto</span>
            <span class="payslip-metric-val">${escapeHtml(Data.formatMoney(g.gross, g.currency))}</span>
          </div>
          <div class="payslip-metric">
            <span class="payslip-stat-label">Skatt (${g.effectiveTaxRate}%)</span>
            <span class="payslip-metric-val is-tax">${escapeHtml(Data.formatMoney(g.taxWithheld, g.currency))}</span>
          </div>
          <div class="payslip-metric">
            <span class="payslip-stat-label">Utbetalt</span>
            <span class="payslip-metric-val">${escapeHtml(Data.formatMoney(g.net, g.currency))}</span>
          </div>
        </div>
      </div>`
      )
      .join("");

    const rowsHtml = yearPayslips
      .slice()
      .sort((a, b) => (b.period || b.date || "").localeCompare(a.period || a.date || ""))
      .map((p) => {
        const pct = p.gross > 0 ? Math.round((p.taxWithheld / p.gross) * 1000) / 10 : 0;
        return `
          <div class="payslip-row">
            <div class="payslip-row-left" data-view-payslip="${escapeHtml(p.id)}" title="Åpne lønnsslipp">
              <span class="payslip-row-icon" aria-hidden="true">${Data.iconSvg("file-text", "ui-icon-sm")}</span>
              <div class="payslip-row-copy">
                <span class="payslip-row-title">${escapeHtml(p.period || p.date)} · ${escapeHtml(p.employer || "Arbeidsgiver")}</span>
                <span class="payslip-row-sub">Brutto ${escapeHtml(Data.formatMoney(p.gross, p.currency))} · Skatt ${escapeHtml(Data.formatMoney(p.taxWithheld, p.currency))} (${pct}%)</span>
              </div>
            </div>
            <div class="payslip-row-right">
              <span class="payslip-row-net">${escapeHtml(Data.formatMoney(p.net, p.currency))}</span>
              <button type="button" class="icon-action-btn is-danger" data-delete-payslip="${escapeHtml(p.id)}" aria-label="Slett lønnsslipp" title="Slett">
                ${Data.iconSvg("trash-2", "ui-icon-sm")}
              </button>
            </div>
          </div>
        `;
      })
      .join("");

    els.overviewDrawerBody.innerHTML = `
      <div class="drawer-section">
        <button type="button" class="payslip-empty-drop" data-upload-payslips="1">
          ${Data.iconSvg("file-text", "ui-icon-md")}
          <span>Last opp lønnsslipper (PDF eller bilde)</span>
        </button>
        ${yearPillsHtml}
        ${summaryCardsHtml}
        ${rowsHtml ? `<div class="payslip-list">${rowsHtml}</div>` : `<p class="report-empty">Ingen lønnsslipper registrert for ${escapeHtml(state.activeTaxYear)}.</p>`}
      </div>
    `;
  }

  function renderTodoDrawerContent() {
    if (!Array.isArray(state.todos)) state.todos = Data.createDefaultTodos ? Data.createDefaultTodos() : [];
    const done = state.todos.filter((t) => t.done).length;
    els.overviewDrawerTitle.textContent = "To-do";
    els.overviewDrawerSub.textContent = `${done} av ${state.todos.length} fullført`;

    const itemsHtml = state.todos
      .map(
        (t) => `
      <div class="todo-item ${t.done ? "is-done" : ""}">
        <button type="button" class="todo-check-btn" data-toggle-todo="${escapeHtml(t.id)}" aria-label="${t.done ? "Marker som ufullført" : "Marker som fullført"}" aria-pressed="${String(Boolean(t.done))}">
          <span class="todo-checkbox">${t.done ? Data.iconSvg("check", "ui-icon-xs") : ""}</span>
          <span class="todo-text">${escapeHtml(t.text)}</span>
        </button>
        <button type="button" class="icon-action-btn is-danger" data-delete-todo="${escapeHtml(t.id)}" aria-label="Fjern oppgave" title="Fjern">
          ${Data.iconSvg("trash-2", "ui-icon-sm")}
        </button>
      </div>`
      )
      .join("");

    els.overviewDrawerBody.innerHTML = `
      <div class="drawer-section">
        <form id="todoAddForm" class="todo-add-form">
          <input type="text" id="todoAddInput" class="drawer-search todo-add-input" placeholder="Legg til oppgave..." maxlength="120" />
          <button type="submit" class="circle-btn circle-btn-sm" aria-label="Legg til oppgave" title="Legg til">
            <svg class="icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
          </button>
        </form>
        ${itemsHtml ? `<div class="todo-list">${itemsHtml}</div>` : `<p class="report-empty">Ingen oppgaver ennå.</p>`}
      </div>
    `;
  }

  function renderCountryExpensesDrawerContent(countryCode) {
    const isDk = countryCode === "DK";
    const cur = isDk ? "DKK" : "NOK";
    const countryName = isDk ? "Danmark" : "Norge";
    const year = state.activeTaxYear;
    const receipts = state.receipts
      .filter((r) => r.taxYear === year && r.currency === cur)
      .sort((a, b) => (b.date || "").localeCompare(a.date || ""));
    const counts = getCountryCountsForYear(year);
    const daysCount = isDk ? counts.dk : counts.no;
    const groups = Data.groupByCurrency(receipts);
    const total = groups[0]?.total || 0;
    const deductible = groups[0]?.deductibleTotal || 0;

    els.overviewDrawerTitle.textContent = `${countryName} (${countryCode})`;
    els.overviewDrawerSub.textContent = `${year} · ${receipts.length} utlegg · ${daysCount} ${daysCount === 1 ? "dag" : "dager"} registrert`;

    const catBarsHtml = (groups[0]?.categories || [])
      .map((cb) => {
        const pct = total > 0 ? Math.max(4, Math.round((cb.total / total) * 100)) : 0;
        return `
          <div class="drawer-cat-row">
            <div class="cat-row-top">
              <div class="cat-row-left">
                <span class="cat-icon-box" aria-hidden="true">${Data.iconSvg(cb.category.icon, "ui-icon-sm")}</span>
                <span class="cat-name">${escapeHtml(cb.category.name)}</span>
                <span class="cat-count">${cb.items.length}</span>
              </div>
              <span class="cat-total">${escapeHtml(Data.formatMoney(cb.total, cur))}</span>
            </div>
            <div class="cat-bar-track" aria-hidden="true">
              <div class="cat-bar-fill" style="width: ${pct}%"></div>
            </div>
          </div>
        `;
      })
      .join("");

    const listHtml = receipts
      .map((r) => {
        const cat = Data.getCategory(r.category);
        const hasImg = r.attachment && r.attachment.dataUrl;
        return `
          <button type="button" class="vault-item" data-view-receipt="${escapeHtml(r.id)}">
            ${
              hasImg
                ? `<img class="vault-item-thumb" src="${r.attachment.dataUrl}" alt="${escapeHtml(r.merchant)}" />`
                : `<span class="vault-item-icon" aria-hidden="true">${Data.iconSvg(cat.icon, "ui-icon-md")}</span>`
            }
            <div class="vault-item-info">
              <div class="vault-item-title">${escapeHtml(r.merchant)}</div>
              <div class="vault-item-sub">${escapeHtml(Data.formatDateShort(r.date))} · ${escapeHtml(cat.name)}</div>
            </div>
            <span class="vault-item-amount">${escapeHtml(Data.formatMoney(r.amount, cur))}</span>
          </button>
        `;
      })
      .join("");

    els.overviewDrawerBody.innerHTML = `
      <div class="drawer-section">
        <div class="payslip-summary-card">
          <div class="payslip-metrics drawer-metrics">
            <div class="payslip-metric">
              <span class="payslip-stat-label">Totalt</span>
              <span class="payslip-metric-val">${escapeHtml(Data.formatMoney(total, cur))}</span>
            </div>
            <div class="payslip-metric">
              <span class="payslip-stat-label">Fradrag</span>
              <span class="payslip-metric-val is-tax">${escapeHtml(Data.formatMoney(deductible, cur))}</span>
            </div>
            <div class="payslip-metric">
              <span class="payslip-stat-label">Dager</span>
              <span class="payslip-metric-val">${daysCount}</span>
            </div>
          </div>
        </div>
        ${catBarsHtml ? `<div class="drawer-cats">${catBarsHtml}</div>` : ""}
        ${listHtml ? `<div class="drawer-receipts-list">${listHtml}</div>` : `<p class="report-empty">Ingen ${cur}-utlegg registrert for ${escapeHtml(year)}.</p>`}
      </div>
    `;
  }

  function upsertPayslip(entry, att) {
    if (!Array.isArray(state.payslips)) state.payslips = [];
    const keyEmployer = (entry.employer || "").trim().toLowerCase();
    const existingIdx = state.payslips.findIndex(
      (p) =>
        p.taxYear === entry.taxYear &&
        p.period === entry.period &&
        p.currency === entry.currency &&
        (p.employer || "").trim().toLowerCase() === keyEmployer
    );
    if (existingIdx !== -1 && entry.gross > 0) {
      const existingId = state.payslips[existingIdx].id;
      state.payslips[existingIdx] = { ...entry, id: existingId };
      if (Files && att) Files.saveFile(existingId, att);
      return state.payslips[existingIdx];
    }
    if (Files && att) Files.saveFile(entry.id, att);
    state.payslips.unshift(entry);
    return entry;
  }

  async function handlePayslipFilesUpload(fileList) {
    const files = Array.from(fileList || []).filter(
      (f) => f.type.startsWith("image/") || f.type === "application/pdf" || /\.pdf$/i.test(f.name)
    );
    if (!files.length) {
      showToast("Velg PDF eller bilde av lønnsslipp");
      return;
    }
    if (!Array.isArray(state.payslips)) state.payslips = [];

    const apiKey = (state.geminiApiKey || "").trim();
    showToast(
      apiKey
        ? `Leser ${files.length} ${files.length === 1 ? "fil" : "filer"} for alle lønnsslipper med Gemini…`
        : `Lagrer ${files.length} ${files.length === 1 ? "lønnsslipp" : "lønnsslipper"}…`
    );

    let saved = 0;
    const yearCounts = {};
    for (const file of files.slice(0, 12)) {
      const att = await readFileAsAttachment(file);
      let extractedList = [];

      if (apiKey && Gemini) {
        try {
          const result = await Gemini.analyze({
            apiKey,
            model: state.geminiModel || Gemini.DEFAULT_MODEL,
            text: "Denne filen kan inneholde FLERE lønnsslipper over flere sider (f.eks. fra 2025 til i dag). Sett intent='payslip' og trekk ut HVER ENESTE lønnsslipp/måned som et eget objekt i 'payslips'-arrayen med riktig periode (YYYY-MM), taxYear (YYYY), dato (YYYY-MM-DD), arbeidsgiver, valuta, bruttolønn, forskuddstrekk/A-skat og utbetalt netto.",
            attachments: [att],
            context: {
              categories: Data.CATEGORIES,
              activeTaxYear: state.activeTaxYear,
              defaultCurrency: state.defaultCurrency,
              today: Data.todayIso(),
              summaryText: Gemini.buildVaultSummaryText(state.receipts, Data),
              payslipsSummary: Gemini.buildPayslipsSummaryText(state.payslips, Data, state.activeTaxYear),
              taxRule: state.taxProfile?.savedRuleText || "",
              daysSummary: Gemini.buildDaysSummaryText(state.countryDays, state.activeTaxYear),
            },
          });
          if (Array.isArray(result.payslips) && result.payslips.length > 0) {
            extractedList = result.payslips;
          }
        } catch {
          extractedList = [];
        }
      }

      if (extractedList.length > 0) {
        for (let i = 0; i < extractedList.length; i++) {
          const raw = extractedList[i];
          const derivedYear = /^\d{4}/.test(raw.period || "")
            ? raw.period.slice(0, 4)
            : /^\d{4}/.test(raw.date || "")
            ? raw.date.slice(0, 4)
            : raw.taxYear || state.activeTaxYear;
          const entry = {
            id: Data.createId("psl"),
            ...raw,
            taxYear: ["2024", "2025", "2026"].includes(derivedYear) ? derivedYear : raw.taxYear || state.activeTaxYear,
            attachment: { name: att.name, type: att.type, dataUrl: att.dataUrl },
            createdAt: Date.now() + i,
          };
          upsertPayslip(entry, att);
          yearCounts[entry.taxYear] = (yearCounts[entry.taxYear] || 0) + 1;
          saved += 1;
        }
      } else {
        const cleanName = (att.name || "Lønnsslipp").replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ");
        const entry = {
          id: Data.createId("psl"),
          employer: cleanName,
          period: state.activeTaxYear + "-" + String(new Date().getMonth() + 1).padStart(2, "0"),
          date: Data.todayIso(),
          taxYear: state.activeTaxYear,
          currency: state.defaultCurrency || "NOK",
          gross: 0,
          taxWithheld: 0,
          net: 0,
          socialSecurity: 0,
          pensionEmployee: 0,
          note: apiKey ? "Kunne ikke lese tall automatisk" : "Legg inn Gemini-nøkkel for automatisk avlesing",
          attachment: { name: att.name, type: att.type, dataUrl: att.dataUrl },
          parsedBy: "manual",
          createdAt: Date.now(),
        };
        upsertPayslip(entry, att);
        yearCounts[entry.taxYear] = (yearCounts[entry.taxYear] || 0) + 1;
        saved += 1;
      }
    }

    persist();
    if (activeView === "overview") renderOverview();
    const breakdown = Object.entries(yearCounts)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([y, c]) => `${y}: ${c}`)
      .join(" · ");
    showToast(
      breakdown
        ? `${saved} ${saved === 1 ? "lønnsslipp" : "lønnsslipper"} lagret (${breakdown})`
        : `${saved} ${saved === 1 ? "lønnsslipp" : "lønnsslipper"} lagret`
    );
  }

  function renderTaxGuidance() {
    if (!els.taxGuidanceSection || !Gemini) return;
    const computed = Gemini.buildLocalTaxReport({
      receipts: state.receipts,
      countryDays: state.countryDays,
      activeTaxYear: state.activeTaxYear,
      taxProfile: state.taxProfile,
      dataHelper: Data,
    });
    const report =
      state.taxReportSummary && state.taxReportSummary.taxYear === state.activeTaxYear
        ? state.taxReportSummary
        : computed;

    const hasKey = Boolean((state.geminiApiKey || "").trim());
    const renderEntryRows = (entries, emptyText) => {
      if (!entries || !entries.length) {
        return `<p class="report-empty">${escapeHtml(emptyText)}</p>`;
      }
      return entries
        .map((e) => {
          const copyText = `${e.field} · ${e.label}: ${e.value}`;
          return `
            <div class="report-line">
              <div class="report-line-copy">
                <span class="report-line-label">${escapeHtml(e.label)}</span>
                <span class="report-line-field">${escapeHtml(e.field)}</span>
              </div>
              <div class="report-line-right">
                <span class="report-line-value">${escapeHtml(e.value)}</span>
                <button type="button" class="report-copy-btn" data-copy-report="${escapeHtml(copyText)}" aria-label="Copy ${escapeHtml(e.label)}" title="Kopier">
                  ${Data.iconSvg("copy", "ui-icon-xs")}
                </button>
              </div>
            </div>
          `;
        })
        .join("");
    };

    els.taxGuidanceSection.innerHTML = `
      <div class="report-header-row">
        <div class="report-header-left">
          <h3 class="report-section-title">Skatterapport (${escapeHtml(state.activeTaxYear)})</h3>
          <span class="report-headline-pill">${escapeHtml(report.headline)}</span>
        </div>
        <div class="report-header-actions">
          ${
            hasKey
              ? `<button type="button" class="circle-btn circle-btn-sm" data-refresh-report="1" aria-label="${report.source === "gemini" ? "Oppdatert — oppdater på nytt" : "Oppdater skatterapport"}" title="${report.source === "gemini" ? "Oppdatert (oppdater på nytt)" : "Oppdater"}">
                  ${Data.iconSvg("refresh-cw", "ui-icon-sm")}
                </button>`
              : ""
          }
          <button type="button" class="circle-btn circle-btn-sm" data-open-personalize="1" aria-label="${state.taxProfile ? "Rediger skatteregel" : "Tilpass skatteregel"}" title="${state.taxProfile ? "Skatteregel" : "Tilpass"}">
            ${Data.iconSvg("sliders-horizontal", "ui-icon-sm")}
          </button>
        </div>
      </div>

      <div class="guidance-grid">
        <div class="authority-card">
          <div class="authority-head">
            <div class="authority-brand">
              <span class="cur-badge" data-cur="DKK">DK</span>
              <h4 class="authority-title">skat.dk</h4>
            </div>
            <a class="authority-link" href="https://skat.dk/en-us/individuals/cross-border-tax-matters" target="_blank" rel="noopener noreferrer">
              <span>TastSelv</span>
              ${Data.iconSvg("external-link", "ui-icon-xs")}
            </a>
          </div>
          <div class="report-lines-list">
            ${renderEntryRows(report.dkEntries, "Ingen DKK-kvitteringer eller DK-dager registrert ennå.")}
          </div>
        </div>

        <div class="authority-card">
          <div class="authority-head">
            <div class="authority-brand">
              <span class="cur-badge" data-cur="NOK">NO</span>
              <h4 class="authority-title">skatteetaten.no</h4>
            </div>
            <a class="authority-link" href="https://www.skatteetaten.no/en/person/taxes/" target="_blank" rel="noopener noreferrer">
              <span>Skattemeldingen</span>
              ${Data.iconSvg("external-link", "ui-icon-xs")}
            </a>
          </div>
          <div class="report-lines-list">
            ${renderEntryRows(report.noEntries, "Ingen NOK-kvitteringer eller NO-dager registrert ennå.")}
          </div>
        </div>
      </div>
      ${report.otherCurrencyNote ? `<p class="report-other-note">${escapeHtml(report.otherCurrencyNote)}</p>` : ""}
    `;
  }

  async function refreshTaxReportWithGemini() {
    const apiKey = (state.geminiApiKey || "").trim();
    if (!apiKey || !Gemini) {
      showToast("Legg inn Gemini-nøkkel i Innstillinger først");
      return;
    }
    showToast("Oppdaterer skatterapport med Gemini…");
    try {
      const summary = await Gemini.generateTaxReport({
        apiKey,
        model: state.geminiModel || Gemini.DEFAULT_MODEL,
        receipts: state.receipts,
        countryDays: state.countryDays,
        activeTaxYear: state.activeTaxYear,
        taxProfile: state.taxProfile,
        dataHelper: Data,
      });
      state.taxReportSummary = { ...summary, taxYear: state.activeTaxYear };
      persist();
      renderTaxGuidance();
      showToast("Skatterapport oppdatert");
    } catch (err) {
      showToast(`Couldn't refresh (${err.message})`);
    }
  }

  /* ------------------------------------------------------------------------
     Days View — Country Workday Tracker
     ------------------------------------------------------------------------ */

  function cycleCountry(current) {
    if (!current) return "DK";
    if (current === "DK") return "NO";
    if (current === "NO") return "OTHER";
    return null;
  }

  function getCountryCountsForYear(year) {
    const map = state.countryDays || {};
    const prefix = `${year}-`;
    let dk = 0;
    let no = 0;
    let other = 0;
    for (const [iso, country] of Object.entries(map)) {
      if (!iso.startsWith(prefix)) continue;
      if (country === "DK") dk++;
      else if (country === "NO") no++;
      else if (country === "OTHER") other++;
    }
    return { dk, no, other, total: dk + no + other };
  }

  function renderDays() {
    if (!els.calGrid) return;
    if (!state.countryDays || typeof state.countryDays !== "object") state.countryDays = {};

    const year = String(calendarYear);
    const counts = getCountryCountsForYear(year);
    const dkPct = counts.total > 0 ? Math.round((counts.dk / counts.total) * 100) : 0;
    const noPct = counts.total > 0 ? Math.round((counts.no / counts.total) * 100) : 0;
    const otherPct = counts.total > 0 ? Math.max(0, 100 - dkPct - noPct) : 0;

    els.daysSubtitle.textContent = `${year} · ${counts.total} registrerte ${counts.total === 1 ? "dag" : "dager"} for skattedokumentasjon`;

    els.daysSummaryGrid.classList.toggle("has-other", counts.other > 0);
    els.daysSummaryGrid.innerHTML = `
      <div class="days-summary-card">
        <div class="days-card-head">
          <span class="cur-badge" data-cur="DKK">DK</span>
          <span class="ctc-count">Denmark</span>
        </div>
        <div class="days-card-value">${counts.dk} <span style="font-size:0.55em;font-weight:500;color:var(--text-muted)">days</span></div>
        <div class="days-card-sub">${counts.total ? `${dkPct}% av registrerte dager` : "Ingen dager ennå"}</div>
      </div>
      <div class="days-summary-card">
        <div class="days-card-head">
          <span class="cur-badge" data-cur="NOK">NO</span>
          <span class="ctc-count">Norway</span>
        </div>
        <div class="days-card-value">${counts.no} <span style="font-size:0.55em;font-weight:500;color:var(--text-muted)">days</span></div>
        <div class="days-card-sub">${counts.total ? `${noPct}% av registrerte dager` : "Ingen dager ennå"}</div>
      </div>
      ${
        counts.other > 0
          ? `<div class="days-summary-card">
              <div class="days-card-head">
                <span class="cat-pill">Other</span>
                <span class="ctc-count">Abroad</span>
              </div>
              <div class="days-card-value">${counts.other} <span style="font-size:0.55em;font-weight:500;color:var(--text-muted)">days</span></div>
              <div class="days-card-sub">${otherPct}% av registrerte dager</div>
            </div>`
          : ""
      }
    `;

    const targetRule = state.taxProfile?.ruleSummary ? `Rule: ${escapeHtml(state.taxProfile.ruleSummary)}` : "DK / NO Split";
    els.daysRatioCard.innerHTML = `
      <div class="ratio-head">
        <span>${targetRule}</span>
        <span>${counts.total ? `${dkPct}% DK · ${noPct}% NO${counts.other ? ` · ${otherPct}% Other` : ""}` : "Trykk på dager i kalenderen"}</span>
      </div>
      <div class="ratio-bar" role="img" aria-label="Country day distribution">
        ${counts.dk ? `<div class="ratio-seg is-dk" style="width:${dkPct}%"></div>` : ""}
        ${counts.no ? `<div class="ratio-seg is-no" style="width:${noPct}%"></div>` : ""}
        ${counts.other ? `<div class="ratio-seg is-other" style="width:${otherPct}%"></div>` : ""}
      </div>
    `;

    const monthDate = new Date(calendarYear, calendarMonth, 1);
    els.calMonthTitle.textContent = monthDate.toLocaleDateString("nb-NO", { month: "long", year: "numeric" });

    const firstWeekday = (monthDate.getDay() + 6) % 7; // Monday = 0
    const daysInMonth = new Date(calendarYear, calendarMonth + 1, 0).getDate();
    const today = Data.todayIso();
    const cells = [];

    for (let i = 0; i < firstWeekday; i++) {
      cells.push(`<div class="cal-cell is-empty" aria-hidden="true"></div>`);
    }

    for (let d = 1; d <= daysInMonth; d++) {
      const mm = String(calendarMonth + 1).padStart(2, "0");
      const dd = String(d).padStart(2, "0");
      const iso = `${calendarYear}-${mm}-${dd}`;
      const country = state.countryDays[iso] || "";
      const cls = country === "DK" ? "is-dk" : country === "NO" ? "is-no" : country === "OTHER" ? "is-other" : "";
      const isToday = iso === today ? "is-today" : "";
      const codeLabel = country === "DK" ? "DK" : country === "NO" ? "NO" : country === "OTHER" ? "OT" : "";
      cells.push(`
        <button type="button" class="cal-cell ${cls} ${isToday}" data-cal-day="${iso}" aria-label="${iso}${country ? ` — ${country}` : ""}">
          <span class="cal-day-num">${d}</span>
          ${codeLabel ? `<span class="cal-day-code">${codeLabel}</span>` : ""}
        </button>
      `);
    }

    els.calGrid.innerHTML = cells.join("");
  }

  function openDayRangeModal() {
    const mm = String(calendarMonth + 1).padStart(2, "0");
    els.rangeStart.value = `${calendarYear}-${mm}-01`;
    els.rangeEnd.value = Data.todayIso().startsWith(`${calendarYear}-${mm}`) ? Data.todayIso() : `${calendarYear}-${mm}-05`;
    if (DatePicker) {
      DatePicker.refresh(els.rangeStart);
      DatePicker.refresh(els.rangeEnd);
    }

    const card = els.dayRangeModalBackdrop.querySelector(".popover-card");
    if (card && els.logRangeBtn) {
      const rect = els.logRangeBtn.getBoundingClientRect();
      const cardW = Math.min(340, window.innerWidth - 24);
      let left = rect.right - cardW;
      let top = rect.bottom + 8;
      if (left < 12) left = 12;
      if (left + cardW > window.innerWidth - 12) left = window.innerWidth - cardW - 12;
      if (top + 290 > window.innerHeight - 12) top = Math.max(12, window.innerHeight - 302);
      card.style.left = `${left}px`;
      card.style.top = `${top}px`;
    }

    els.dayRangeModalBackdrop.classList.remove("is-hidden");
    els.dayRangeModalBackdrop.setAttribute("aria-hidden", "false");
  }

  function closeDayRangeModal() {
    if (DatePicker) DatePicker.close();
    els.dayRangeModalBackdrop.classList.add("is-hidden");
    els.dayRangeModalBackdrop.setAttribute("aria-hidden", "true");
  }

  function exportDaysCsv() {
    const entries = Object.entries(state.countryDays || {})
      .filter(([iso]) => iso.startsWith(`${calendarYear}-`))
      .sort(([a], [b]) => a.localeCompare(b));
    if (!entries.length) {
      showToast(`Ingen dager registrert i ${calendarYear}`);
      return;
    }
    const lines = ["Date,Country Code,Country"];
    for (const [iso, code] of entries) {
      const name = Data.COUNTRY_META[code]?.name || code;
      lines.push(`"${iso}","${code}","${name}"`);
    }
    downloadFile(`mindkeep-days-${calendarYear}.csv`, lines.join("\n"), "text/csv;charset=utf-8;");
    showToast(`Exported mindkeep-days-${calendarYear}.csv`);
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
        const haystack = [r.merchant, r.currency, r.taxYear, cat, r.note, r.attachment?.name]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        return query.split(/\s+/).every((token) => haystack.includes(token));
      })
      .sort((a, b) => (b.date || "").localeCompare(a.date || ""));

    const totalCount = state.receipts.length;
    const yearCount = state.receipts.filter((r) => r.taxYear === state.activeTaxYear).length;
    els.vaultCountLabel.textContent = query
      ? `${list.length} matching`
      : yearCount === totalCount
      ? `${totalCount} ${totalCount === 1 ? "dokument" : "dokumenter"} lagret`
      : `${yearCount} in ${state.activeTaxYear} · ${totalCount} total`;

    if (!list.length) {
      els.vaultList.innerHTML = `<p class="msg-assistant-text" style="text-align:center;margin-top:24px;">Ingen treff.</p>`;
      return;
    }

    els.vaultList.innerHTML = list
      .map((r) => {
        const cat = Data.getCategory(r.category);
        const hasImg = r.attachment && r.attachment.dataUrl;
        return `
          <button type="button" class="vault-item" data-view-receipt="${escapeHtml(r.id)}">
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
      showToast("Ingen kvitteringer å eksportere");
      return;
    }

    const header = ["Date", "Skatteår", "Merchant", "Category", "Currency", "Amount", "Skattestatus", "Attachment", "Note"];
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
    showToast("Sikkerhetskopi lastet ned");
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
    els.tabDays.addEventListener("click", () => switchView("days"));

    // Days view interactions
    els.calPrevBtn.addEventListener("click", () => {
      calendarMonth -= 1;
      if (calendarMonth < 0) {
        calendarMonth = 11;
        calendarYear -= 1;
      }
      renderDays();
    });
    els.calNextBtn.addEventListener("click", () => {
      calendarMonth += 1;
      if (calendarMonth > 11) {
        calendarMonth = 0;
        calendarYear += 1;
      }
      renderDays();
    });
    els.calGrid.addEventListener("click", (e) => {
      const cell = e.target.closest("[data-cal-day]");
      if (!cell) return;
      const iso = cell.dataset.calDay;
      if (!state.countryDays || typeof state.countryDays !== "object") state.countryDays = {};
      const next = cycleCountry(state.countryDays[iso]);
      if (next) state.countryDays[iso] = next;
      else delete state.countryDays[iso];
      persist();
      renderDays();
    });
    els.logRangeBtn.addEventListener("click", openDayRangeModal);
    els.exportDaysCsvBtn.addEventListener("click", exportDaysCsv);
    els.closeDayRangeModal.addEventListener("click", closeDayRangeModal);
    els.cancelDayRangeBtn.addEventListener("click", closeDayRangeModal);
    els.dayRangeModalBackdrop.addEventListener("click", (e) => {
      if (e.target === els.dayRangeModalBackdrop) closeDayRangeModal();
    });
    els.dayRangeForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const country = els.rangeCountry.value;
      const days = Data.expandDateRange(els.rangeStart.value, els.rangeEnd.value);
      if (!days.length) {
        showToast("Velg gyldige datoer");
        return;
      }
      if (!state.countryDays || typeof state.countryDays !== "object") state.countryDays = {};
      for (const iso of days) {
        if (country === "CLEAR") delete state.countryDays[iso];
        else state.countryDays[iso] = country;
      }
      const [yy, mm] = days[0].split("-");
      calendarYear = Number(yy) || calendarYear;
      calendarMonth = (Number(mm) || 1) - 1;
      persist();
      closeDayRangeModal();
      renderDays();
      showToast(
        country === "CLEAR"
          ? `Cleared ${days.length} ${days.length === 1 ? "dag" : "dager"}`
          : `Logged ${days.length} ${days.length === 1 ? "dag" : "dager"} in ${Data.COUNTRY_META[country]?.name || country}`
      );
    });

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
      if (els.chatInput.value.trim()) cancelAutoClearChat();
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
      showToast(`Byttet til skatteår ${state.activeTaxYear}`);
    });
    if (els.rolePillBtn && els.roleMenu) {
      els.rolePillBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        const willOpen = els.roleMenu.classList.contains("is-hidden");
        closeAllMenus();
        els.roleMenu.classList.toggle("is-hidden", !willOpen);
        els.rolePillBtn.setAttribute("aria-expanded", String(willOpen));
      });
      els.roleMenu.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-chat-role]");
        if (!btn) return;
        const nextRole = btn.dataset.chatRole || "general";
        state.activeChatRole = nextRole;
        persist();
        closeAllMenus();
        updateRoleUi();
        const roleObj = Data.getChatRole ? Data.getChatRole(nextRole) : { label: nextRole };
        showToast(`Rolle: ${roleObj.label}`);
        els.chatInput.focus();
      });
    }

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
    if (els.payslipFileInput) {
      els.payslipFileInput.addEventListener("change", (e) => {
        handlePayslipFilesUpload(e.target.files);
        e.target.value = "";
      });
    }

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
    if (els.closeOverviewDrawerBtn) {
      els.closeOverviewDrawerBtn.addEventListener("click", closeOverviewDrawer);
    }
    if (els.overviewDrawerBackdrop) {
      els.overviewDrawerBackdrop.addEventListener("click", closeOverviewDrawer);
    }
    document.addEventListener("submit", (e) => {
      if (e.target && e.target.id === "todoAddForm") {
        e.preventDefault();
        const input = $("todoAddInput");
        const text = (input?.value || "").trim();
        if (!text) return;
        if (!Array.isArray(state.todos)) state.todos = [];
        state.todos.unshift({ id: Data.createId("todo"), text, done: false });
        persist();
        renderOverview();
        const nextInput = $("todoAddInput");
        if (nextInput) nextInput.focus();
      }
    });

    // Delegated clicks inside chat thread, overview & vault
    document.addEventListener("click", (e) => {
      // Close floating menus on outside click
      if (!e.target.closest(".popover-anchor")) {
        closeAllMenus();
      }

      const openOvDrawerBtn = e.target.closest("[data-open-overview-drawer]");
      if (openOvDrawerBtn) {
        openOverviewDrawer(openOvDrawerBtn.dataset.openOverviewDrawer);
        return;
      }

      const toggleTodoBtn = e.target.closest("[data-toggle-todo]");
      if (toggleTodoBtn) {
        const todo = (state.todos || []).find((t) => t.id === toggleTodoBtn.dataset.toggleTodo);
        if (todo) {
          todo.done = !todo.done;
          persist();
          renderOverview();
        }
        return;
      }

      const deleteTodoBtn = e.target.closest("[data-delete-todo]");
      if (deleteTodoBtn) {
        const id = deleteTodoBtn.dataset.deleteTodo;
        state.todos = (state.todos || []).filter((t) => t.id !== id);
        persist();
        renderOverview();
        showToast("Oppgave fjernet");
        return;
      }

      const personalizeBtn = e.target.closest("[data-open-personalize]");
      if (personalizeBtn) {
        openPersonalizeModal();
        return;
      }

      const refreshReportBtn = e.target.closest("[data-refresh-report]");
      if (refreshReportBtn) {
        refreshTaxReportWithGemini();
        return;
      }

      const uploadPayslipsBtn = e.target.closest("[data-upload-payslips]");
      if (uploadPayslipsBtn && els.payslipFileInput) {
        els.payslipFileInput.click();
        return;
      }

      const switchYearBtn = e.target.closest("[data-switch-year]");
      if (switchYearBtn) {
        state.activeTaxYear = switchYearBtn.dataset.switchYear;
        persist();
        if (activeView === "overview") renderOverview();
        showToast(`Viser skatteår ${state.activeTaxYear}`);
        return;
      }

      const delPayslipBtn = e.target.closest("[data-delete-payslip]");
      if (delPayslipBtn) {
        const id = delPayslipBtn.dataset.deletePayslip;
        state.payslips = (state.payslips || []).filter((p) => p.id !== id);
        if (Files) Files.deleteFile(id);
        persist();
        renderChat();
        if (activeView === "overview") renderOverview();
        showToast("Lønnsslipp fjernet");
        return;
      }

      const viewPayslipBtn = e.target.closest("[data-view-payslip]");
      if (viewPayslipBtn) {
        const p = (state.payslips || []).find((item) => item.id === viewPayslipBtn.dataset.viewPayslip);
        if (p) {
          closeAllMenus();
          cancelAutoClearChat();
          cleanupViewerBlob();
          activeViewerReceiptId = null;
          els.viewerTitle.textContent = `${p.employer || "Arbeidsgiver"} (${p.period || p.taxYear})`;
          els.viewerSubtitle.textContent = `Brutto ${Data.formatMoney(p.gross, p.currency)} · Skatt ${Data.formatMoney(p.taxWithheld, p.currency)} · Netto ${Data.formatMoney(p.net, p.currency)}`;
          els.viewerOpenTabBtn.classList.add("is-hidden");
          els.viewerDownloadBtn.classList.add("is-hidden");
          els.viewerBody.innerHTML = `<div class="vds-missing-file" style="padding:40px 20px;">Laster lønnsslipp…</div>`;
          els.receiptViewerBackdrop.classList.remove("is-hidden");
          els.receiptViewerBackdrop.setAttribute("aria-hidden", "false");
          (async () => {
            const stored = Files ? await Files.getFile(p.id) : null;
            const fileName = stored?.name || p.attachment?.name || `${p.period || "lonnsslipp"}.pdf`;
            const fileType = stored?.type || p.attachment?.type || "";
            const dataUrl = stored?.dataUrl || p.attachment?.dataUrl || null;
            const rawBase64 = stored?.rawBase64 || null;
            if (fileType.startsWith("image/") && dataUrl) {
              els.viewerBody.innerHTML = `<img class="viewer-img" src="${dataUrl}" alt="${escapeHtml(fileName)}" />`;
              activeViewerDownload = { url: dataUrl, name: fileName };
              els.viewerOpenTabBtn.classList.remove("is-hidden");
              els.viewerDownloadBtn.classList.remove("is-hidden");
            } else if ((fileType === "application/pdf" || /\.pdf$/i.test(fileName)) && rawBase64 && Files) {
              const blobUrl = Files.base64ToBlobUrl(rawBase64, "application/pdf");
              if (blobUrl) {
                activeViewerBlobUrl = blobUrl;
                activeViewerDownload = { url: blobUrl, name: fileName };
                els.viewerBody.innerHTML = `<iframe class="viewer-pdf-frame" src="${blobUrl}" title="${escapeHtml(fileName)}"></iframe>`;
                els.viewerOpenTabBtn.classList.remove("is-hidden");
                els.viewerDownloadBtn.classList.remove("is-hidden");
              }
            } else {
              els.viewerBody.innerHTML = `<div class="vds-missing-file" style="padding:36px 20px;">Ingen lokal fil funnet for denne lønnsslippen.</div>`;
            }
          })();
        }
        return;
      }

      const copyReportBtn = e.target.closest("[data-copy-report]");
      if (copyReportBtn) {
        const text = copyReportBtn.dataset.copyReport || "";
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(
            () => showToast("Kopiert til utklippstavle"),
            () => showToast(text)
          );
        } else {
          showToast(text);
        }
        return;
      }

      const applyTravelBtn = e.target.closest("[data-apply-travel]");
      if (applyTravelBtn) {
        const msg = state.messages.find((m) => m.id === applyTravelBtn.dataset.applyTravel);
        if (msg && msg.travelSuggestion) {
          const s = msg.travelSuggestion;
          const days = Data.expandDateRange(s.startDate, s.endDate);
          if (!state.countryDays || typeof state.countryDays !== "object") state.countryDays = {};
          for (const iso of days) state.countryDays[iso] = s.country;
          s.added = true;
          const [yy, mm] = (s.startDate || "").split("-");
          if (yy && mm) {
            calendarYear = Number(yy) || calendarYear;
            calendarMonth = (Number(mm) || 1) - 1;
          }
          persist();
          renderChat();
          if (activeView === "days") renderDays();
          showToast(
            `Lagt til ${days.length} ${days.length === 1 ? "dag" : "dager"} i ${Data.COUNTRY_META[s.country]?.name || s.country}`
          );
          clearChatIfTasksDone(900, "Reise fullført · Chat tømt");
        }
        return;
      }

      const dismissTravelBtn = e.target.closest("[data-dismiss-travel]");
      if (dismissTravelBtn) {
        const msg = state.messages.find((m) => m.id === dismissTravelBtn.dataset.dismissTravel);
        if (msg && msg.travelSuggestion) {
          msg.travelSuggestion.dismissed = true;
          persist();
          renderChat();
          clearChatIfTasksDone(0, "Forslag avvist · Chat tømt");
        }
        return;
      }

      const gotoDaysBtn = e.target.closest("[data-goto-days]");
      if (gotoDaysBtn) {
        switchView("days");
        return;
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
        cancelAutoClearChat();
        const id = delBtn.dataset.deleteReceipt;
        state.receipts = state.receipts.filter((item) => item.id !== id);
        if (Files) Files.deleteFile(id);
        persist();
        renderChat();
        if (activeView === "overview") renderOverview();
        showToast("Kvittering fjernet");
        return;
      }

      const statusBtn = e.target.closest("[data-toggle-status]");
      if (statusBtn) {
        cancelAutoClearChat();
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
        return;
      }

      const viewBtn = e.target.closest("[data-view-receipt]");
      if (viewBtn) {
        openReceiptViewer(viewBtn.dataset.viewReceipt);
        return;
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
        showToast("Skriv inn et gyldig beløp");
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

      let savedId = id;
      if (id) {
        const idx = state.receipts.findIndex((r) => r.id === id);
        if (idx !== -1) {
          state.receipts[idx] = { ...state.receipts[idx], ...payload };
          showToast("Kvittering oppdatert");
        }
      } else {
        const created = {
          id: Data.createId("rcp"),
          ...payload,
          createdAt: Date.now(),
        };
        savedId = created.id;
        state.receipts.unshift(created);
        state.messages.push({
          id: Data.createId("msg"),
          role: "assistant",
          text: `Added to <strong>${escapeHtml(Data.getCategory(created.category).name)}</strong> (${escapeHtml(created.currency)}):`,
          receiptId: created.id,
          createdAt: Date.now(),
        });
        showToast(`Lagret ${Data.formatMoney(created.amount, created.currency)}`);
      }

      if (savedId && modalAttachment && (modalAttachment.rawBase64 || modalAttachment.dataUrl) && Files) {
        Files.saveFile(savedId, modalAttachment);
      } else if (savedId && !modalAttachment && Files) {
        Files.deleteFile(savedId);
      }

      persist();
      closeReceiptModal();
      renderChat();
      if (activeView === "overview") renderOverview();
      if (els.vaultDrawer.classList.contains("is-open")) renderVault();
      clearChatIfTasksDone(900, "Utlegg lagret · Chat tømt");
    });

    els.deleteEntryBtn.addEventListener("click", () => {
      const id = els.entryId.value;
      if (!id) return;
      state.receipts = state.receipts.filter((r) => r.id !== id);
      if (Files) Files.deleteFile(id);
      persist();
      closeReceiptModal();
      renderChat();
      if (activeView === "overview") renderOverview();
      if (els.vaultDrawer.classList.contains("is-open")) renderVault();
      showToast("Kvittering slettet");
    });

    // Receipt Viewer Modal
    els.closeViewerBtn.addEventListener("click", closeReceiptViewer);
    els.viewerDoneBtn.addEventListener("click", closeReceiptViewer);
    els.receiptViewerBackdrop.addEventListener("click", (e) => {
      if (e.target === els.receiptViewerBackdrop) closeReceiptViewer();
    });
    els.viewerEditBtn.addEventListener("click", () => {
      const r = state.receipts.find((item) => item.id === activeViewerReceiptId);
      closeReceiptViewer();
      if (r) openReceiptModal(r);
    });
    els.viewerDeleteBtn.addEventListener("click", () => {
      const id = activeViewerReceiptId;
      if (!id) return;
      state.receipts = state.receipts.filter((r) => r.id !== id);
      if (Files) Files.deleteFile(id);
      persist();
      closeReceiptViewer();
      renderChat();
      if (activeView === "overview") renderOverview();
      if (els.vaultDrawer.classList.contains("is-open")) renderVault();
      showToast("Kvittering slettet");
    });
    els.viewerOpenTabBtn.addEventListener("click", () => {
      if (!activeViewerDownload?.url) return;
      window.open(activeViewerDownload.url, "_blank", "noopener");
    });
    els.viewerDownloadBtn.addEventListener("click", () => {
      if (!activeViewerDownload?.url) return;
      const a = document.createElement("a");
      a.href = activeViewerDownload.url;
      a.download = activeViewerDownload.name || "receipt";
      document.body.appendChild(a);
      a.click();
      a.remove();
    });

    // Personalize AI Tax Rule Chat Modal
    els.openPersonalizeBtn.addEventListener("click", openPersonalizeModal);
    els.closePersonalizeModal.addEventListener("click", closePersonalizeModal);
    els.personalizeModalBackdrop.addEventListener("click", (e) => {
      if (e.target === els.personalizeModalBackdrop) closePersonalizeModal();
    });
    els.personalizeSendBtn.addEventListener("click", handlePersonalizeSend);
    els.personalizeInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        handlePersonalizeSend();
      }
    });
    els.personalizeChatBody.addEventListener("click", (e) => {
      const exBtn = e.target.closest("[data-personalize-example]");
      if (!exBtn) return;
      els.personalizeInput.value = PERSONALIZE_EXAMPLE;
      els.personalizeInput.focus();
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
      showToast(`Standardvaluta satt til ${state.defaultCurrency}`);
    });
    els.geminiApiKeyInput.addEventListener("input", () => {
      state.geminiApiKey = els.geminiApiKeyInput.value.trim();
      updateGeminiStatusPill();
      persist();
    });
    els.geminiModelSelect.addEventListener("change", () => {
      state.geminiModel = els.geminiModelSelect.value;
      persist();
      showToast(`Gemini-modell satt til ${state.geminiModel}`);
    });
    els.clearGeminiKeyBtn.addEventListener("click", () => {
      state.geminiApiKey = "";
      els.geminiApiKeyInput.value = "";
      updateGeminiStatusPill();
      persist();
      showToast("Gemini API-nøkkel fjernet");
    });
    els.exportJsonBtn.addEventListener("click", exportJson);
    els.clearChatBtn.addEventListener("click", () => {
      state.messages = [];
      persist();
      renderChat();
      closeProfileModal();
      showToast("Chatlogg tømt");
    });
    els.resetSampleBtn.addEventListener("click", () => {
      state.receipts = Data.createSampleReceipts();
      state.messages = [];
      overviewCurrencyFilter = "ALL";
      persist();
      renderChat();
      if (activeView === "overview") renderOverview();
      closeProfileModal();
      showToast("Eksempelkvitteringer gjenopprettet");
    });
    els.clearAllDataBtn.addEventListener("click", () => {
      state.receipts = [];
      state.messages = [];
      overviewCurrencyFilter = "ALL";
      persist();
      renderChat();
      if (activeView === "overview") renderOverview();
      closeProfileModal();
      showToast("Alle kvitteringer slettet");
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
        closeReceiptViewer();
        closePersonalizeModal();
        closeDayRangeModal();
        closeReceiptModal();
        closeProfileModal();
        if (els.vaultDrawer.classList.contains("is-open")) closeVault();
        if (els.overviewDrawer && els.overviewDrawer.classList.contains("is-open")) closeOverviewDrawer();
      }
    });
  }

  /* ------------------------------------------------------------------------
     Init
     ------------------------------------------------------------------------ */

  function init() {
    populateCategorySelect();
    if (DatePicker) DatePicker.enhanceAll();
    updateHeaderBadges();
    renderChat();
    updateComposerButtonState();
    bindEvents();
  }

  init();
})();
