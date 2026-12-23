/* ==========================================================================
   Mindkeep — Custom Native-UI Date Picker Popover
   Replaces browser-default <input type="date"> popups with a calm,
   warm-white floating calendar matching the Mindkeep design system.
   ========================================================================== */

(function (global) {
  let activePopover = null;
  let activeTrigger = null;
  let activeInput = null;
  let viewYear = new Date().getFullYear();
  let viewMonth = new Date().getMonth();

  function formatDisplay(iso) {
    if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return "Select date";
    const d = new Date(iso + "T00:00:00");
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  }

  function todayIso() {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  }

  function close() {
    if (activePopover) {
      activePopover.remove();
      activePopover = null;
    }
    if (activeTrigger) {
      activeTrigger.classList.remove("is-open");
      activeTrigger.setAttribute("aria-expanded", "false");
    }
    activeTrigger = null;
    activeInput = null;
  }

  function positionPopover(trigger, popover) {
    const rect = trigger.getBoundingClientRect();
    const popW = Math.min(286, window.innerWidth - 24);
    const popH = 318;
    let left = rect.left;
    let top = rect.bottom + 8;

    if (left + popW > window.innerWidth - 12) {
      left = Math.max(12, window.innerWidth - popW - 12);
    }
    if (top + popH > window.innerHeight - 12 && rect.top > popH + 16) {
      top = rect.top - popH - 8;
    }

    popover.style.width = `${popW}px`;
    popover.style.left = `${Math.max(12, left)}px`;
    popover.style.top = `${Math.max(12, top)}px`;
  }

  function renderPopover() {
    if (!activePopover || !activeInput) return;
    const selectedIso = activeInput.value || "";
    const today = todayIso();
    const monthDate = new Date(viewYear, viewMonth, 1);
    const title = monthDate.toLocaleDateString("en-GB", { month: "long", year: "numeric" });
    const firstWeekday = (monthDate.getDay() + 6) % 7; // Mon = 0
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const prevMonthDays = new Date(viewYear, viewMonth, 0).getDate();

    const rangeStartId = activeInput.dataset.rangeStart;
    const rangeEndId = activeInput.dataset.rangeEnd;
    const rangeStartVal = rangeStartId ? document.getElementById(rangeStartId)?.value : activeInput.id === "rangeStart" ? selectedIso : "";
    const rangeEndVal = rangeEndId ? document.getElementById(rangeEndId)?.value : activeInput.id === "rangeEnd" ? selectedIso : "";
    const rMin = rangeStartVal && rangeEndVal ? (rangeStartVal <= rangeEndVal ? rangeStartVal : rangeEndVal) : "";
    const rMax = rangeStartVal && rangeEndVal ? (rangeStartVal <= rangeEndVal ? rangeEndVal : rangeStartVal) : "";

    let cells = "";
    for (let i = firstWeekday - 1; i >= 0; i--) {
      cells += `<span class="dp-cell is-muted">${prevMonthDays - i}</span>`;
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${viewYear}-${String(viewMonth + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      const isSelected = iso === selectedIso;
      const isToday = iso === today;
      const inRange = rMin && rMax && iso > rMin && iso < rMax;
      cells += `<button type="button" class="dp-cell ${isSelected ? "is-selected" : ""} ${isToday ? "is-today" : ""} ${inRange ? "is-in-range" : ""}" data-dp-date="${iso}">${d}</button>`;
    }
    const used = firstWeekday + daysInMonth;
    const trailing = used % 7 === 0 ? 0 : 7 - (used % 7);
    for (let t = 1; t <= trailing; t++) {
      cells += `<span class="dp-cell is-muted">${t}</span>`;
    }

    activePopover.innerHTML = `
      <div class="dp-head">
        <button type="button" class="dp-nav" data-dp-nav="-1" aria-label="Previous month">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg>
        </button>
        <span class="dp-title">${title}</span>
        <button type="button" class="dp-nav" data-dp-nav="1" aria-label="Next month">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg>
        </button>
      </div>
      <div class="dp-weekdays" aria-hidden="true">
        <span>M</span><span>T</span><span>W</span><span>T</span><span>F</span><span>S</span><span>S</span>
      </div>
      <div class="dp-grid">${cells}</div>
      <div class="dp-foot">
        <button type="button" class="dp-foot-btn" data-dp-action="clear">Clear</button>
        <button type="button" class="dp-foot-btn is-accent" data-dp-action="today">Today</button>
      </div>
    `;
  }

  function syncTrigger(input) {
    const trigger = input._dpTrigger;
    if (!trigger) return;
    const label = trigger.querySelector(".dp-trigger-label");
    if (label) {
      label.textContent = formatDisplay(input.value);
      trigger.classList.toggle("is-empty", !input.value);
    }
  }

  function open(input, trigger) {
    if (activeInput === input) {
      close();
      return;
    }
    close();
    activeInput = input;
    activeTrigger = trigger;

    const baseIso = input.value && /^\d{4}-\d{2}-\d{2}$/.test(input.value) ? input.value : todayIso();
    const [y, m] = baseIso.split("-").map(Number);
    viewYear = y;
    viewMonth = m - 1;

    const pop = document.createElement("div");
    pop.className = "dp-popover";
    pop.setAttribute("role", "dialog");
    pop.setAttribute("aria-label", "Choose date");
    pop.addEventListener("click", (e) => {
      e.stopPropagation();
      const nav = e.target.closest("[data-dp-nav]");
      if (nav) {
        viewMonth += Number(nav.dataset.dpNav);
        if (viewMonth < 0) {
          viewMonth = 11;
          viewYear -= 1;
        } else if (viewMonth > 11) {
          viewMonth = 0;
          viewYear += 1;
        }
        renderPopover();
        return;
      }

      const dayBtn = e.target.closest("[data-dp-date]");
      if (dayBtn) {
        input.value = dayBtn.dataset.dpDate;
        input.dispatchEvent(new Event("change", { bubbles: true }));
        syncTrigger(input);
        close();
        return;
      }

      const actionBtn = e.target.closest("[data-dp-action]");
      if (actionBtn) {
        if (actionBtn.dataset.dpAction === "today") {
          input.value = todayIso();
        } else {
          input.value = "";
        }
        input.dispatchEvent(new Event("change", { bubbles: true }));
        syncTrigger(input);
        close();
      }
    });

    document.body.appendChild(pop);
    activePopover = pop;
    trigger.classList.add("is-open");
    trigger.setAttribute("aria-expanded", "true");
    renderPopover();
    positionPopover(trigger, pop);
  }

  function enhance(input) {
    if (!input || input._dpEnhanced) return;
    input._dpEnhanced = true;

    input.type = "hidden";

    const trigger = document.createElement("button");
    trigger.type = "button";
    trigger.className = "dp-trigger";
    trigger.setAttribute("aria-haspopup", "dialog");
    trigger.setAttribute("aria-expanded", "false");
    trigger.innerHTML = `
      <span class="dp-trigger-label">${formatDisplay(input.value)}</span>
      <svg class="dp-trigger-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/>
      </svg>
    `;
    input._dpTrigger = trigger;
    input.insertAdjacentElement("afterend", trigger);

    trigger.addEventListener("click", (e) => {
      e.stopPropagation();
      open(input, trigger);
    });

    syncTrigger(input);
  }

  function enhanceAll() {
    document.querySelectorAll('input[type="date"]').forEach(enhance);
  }

  function refresh(input) {
    if (typeof input === "string") {
      input = document.getElementById(input);
    }
    if (input) syncTrigger(input);
  }

  document.addEventListener("click", (e) => {
    if (activePopover && !activePopover.contains(e.target) && !activeTrigger?.contains(e.target)) {
      close();
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && activePopover) {
      close();
    }
  });

  window.addEventListener("resize", () => {
    if (activePopover && activeTrigger) positionPopover(activeTrigger, activePopover);
  });

  global.MindkeepDatePicker = {
    enhance,
    enhanceAll,
    refresh,
    close,
  };
})(window);
