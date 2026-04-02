const PATH_CONFIGS = [
  { id: "path1", label: "Path 1", maxCircle: 5 },
  { id: "path2", label: "Path 2", maxCircle: 6 },
  { id: "path3", label: "Path 3", maxCircle: 5 }
];

const state = {
  spells: [],
  spellsById: new Map(),
  slots: createSlots(),
  slotsById: new Map(),
  selections: new Map(),
  activeSlotId: null,
  openSlotId: null,
  slotSearchQueries: new Map(),
  highlightedSpellId: null
};

state.slotsById = new Map(state.slots.map((slot) => [slot.id, slot]));
state.slots.forEach((slot) => {
  state.selections.set(slot.id, "");
  state.slotSearchQueries.set(slot.id, "");
});

const elements = {
  grid: document.getElementById("builder-grid"),
  statusBadge: document.getElementById("status-badge"),
  statusNote: document.getElementById("status-note"),
  statusProblems: document.getElementById("status-problems"),
  pathSummary: document.getElementById("path-summary"),
  spellCounts: document.getElementById("spell-counts"),
  detailsTitle: document.getElementById("details-title"),
  detailsSummary: document.getElementById("details-summary"),
  detailsContent: document.getElementById("details-content"),
  resetButton: document.getElementById("reset-build")
};

initBuilder().catch((error) => {
  console.error(error);
  showLoadError("Could not load spell data from data/spells.json.");
});

async function initBuilder() {
  if (!elements.grid) {
    return;
  }

  setStatus("Loading", "Loading spell catalog...", []);

  const records = await loadSpellCatalog("./data/spells.json");
  const normalizedSpells = normalizeSpellCatalog(records);

  if (normalizedSpells.length === 0) {
    throw new Error("No spells parsed from data/spells.json.");
  }

  state.spells = normalizedSpells.sort((left, right) => {
    if (left.name === right.name) {
      return left.circle - right.circle;
    }
    return left.name.localeCompare(right.name);
  });
  state.spellsById = new Map(state.spells.map((spell) => [spell.id, spell]));
  state.activeSlotId = state.slots[0]?.id ?? null;
  syncHighlightedSpell();

  renderGrid();
  attachEvents();
  validateAndRender();
}

async function loadSpellCatalog(path) {
  const response = await fetch(path, { cache: "no-store" });
  if (!response.ok) {
    throw new Error("Failed to load spells catalog.");
  }
  return response.json();
}

function normalizeSpellCatalog(records) {
  if (!Array.isArray(records)) {
    return [];
  }

  return records
    .map((record) => normalizeSpellRecord(record))
    .filter((spell) => spell && spell.id && spell.name && Number.isInteger(spell.circle) && spell.circle > 0);
}

function normalizeSpellRecord(record) {
  if (!record || typeof record !== "object") {
    return null;
  }

  const name = String(record.name ?? "").trim();
  const id = sanitizeId(String(record.id ?? ""), name);
  const circle = Number.parseInt(record.circle, 10);
  const casting = normalizeCasting(record.casting);
  const description = typeof record.description === "string"
    ? record.description.trim()
    : "";

  return {
    id,
    name,
    circle,
    casting,
    description
  };
}

function normalizeCasting(casting) {
  const safeCasting = casting && typeof casting === "object" ? casting : {};

  return {
    uses: normalizeMetadataText(safeCasting.uses),
    verbal: normalizeMetadataText(safeCasting.verbal),
    material: normalizeMetadataText(safeCasting.material),
    active: normalizeMetadataText(safeCasting.active),
    caveats: normalizeMetadataList(safeCasting.caveats)
  };
}

function normalizeMetadataText(value) {
  return typeof value === "string" ? value.trim() : "";
}

function normalizeMetadataList(value) {
  if (!Array.isArray(value)) {
    return [];
  }

  return Array.from(
    new Set(
      value
        .map((item) => String(item ?? "").trim())
        .filter(Boolean)
    )
  );
}

function sanitizeId(value, fallbackName) {
  const source = value || fallbackName;
  return source
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function createSlots() {
  const slots = [];
  PATH_CONFIGS.forEach((path) => {
    for (let circle = 1; circle <= path.maxCircle; circle += 1) {
      slots.push({
        id: `${path.id}-circle-${circle}`,
        pathId: path.id,
        pathLabel: path.label,
        circle
      });
    }
  });
  return slots;
}

function renderGrid() {
  if (!elements.grid) {
    return;
  }

  elements.grid.innerHTML = "";

  PATH_CONFIGS.forEach((path) => {
    const column = document.createElement("section");
    column.className = "path-column";
    column.setAttribute("aria-label", path.label);

    const title = document.createElement("h2");
    title.textContent = path.label;
    column.appendChild(title);

    for (let circle = 1; circle <= path.maxCircle; circle += 1) {
      const slot = state.slots.find((item) => item.pathId === path.id && item.circle === circle);
      if (!slot) {
        continue;
      }

      column.appendChild(buildSlotCard(slot));
    }

    elements.grid.appendChild(column);
  });
}

function buildSlotCard(slot) {
  const selectedSpell = getSelectedSpellForSlot(slot.id);
  const isActive = slot.id === state.activeSlotId;
  const isOpen = slot.id === state.openSlotId;
  const filteredSpells = getFilteredSpellsForSlot(slot);

  const row = document.createElement("div");
  row.className = "slot-row";

  const card = document.createElement("div");
  card.className = `slot-card${isActive ? " is-active" : ""}`;
  card.dataset.slotId = slot.id;

  const head = document.createElement("div");
  head.className = "slot-card-head";

  const label = document.createElement("span");
  label.className = "slot-label";
  label.textContent = `Circle ${slot.circle}`;
  head.appendChild(label);

  const tag = document.createElement("span");
  tag.className = `slot-state${selectedSpell ? " is-filled" : ""}`;
  tag.textContent = selectedSpell ? "Chosen" : "Empty";
  head.appendChild(tag);

  const trigger = document.createElement("button");
  trigger.type = "button";
  trigger.className = `slot-trigger${isOpen ? " is-open" : ""}`;
  trigger.dataset.slotTriggerId = slot.id;
  trigger.setAttribute("aria-expanded", isOpen ? "true" : "false");
  trigger.setAttribute("aria-controls", `slot-menu-${slot.id}`);
  trigger.setAttribute("aria-label", `Choose spell for ${describeSlot(slot)}`);

  const value = document.createElement("strong");
  value.className = `slot-value${selectedSpell ? "" : " is-empty"}`;
  value.textContent = selectedSpell ? selectedSpell.name : "Choose a spell";

  const meta = document.createElement("span");
  meta.className = "slot-meta";
  meta.textContent = selectedSpell
    ? `Spell Circle ${selectedSpell.circle} | ${formatCastingSummary(selectedSpell.casting)}`
    : `Accepts Circle ${slot.circle} or lower spells`;

  const caret = document.createElement("span");
  caret.className = "slot-caret";
  caret.textContent = isOpen ? "Close" : "Search";

  trigger.append(value, meta, caret);

  card.append(head, trigger);

  if (isOpen) {
    card.appendChild(buildSlotMenu(slot, filteredSpells));
  }

  const clearButton = document.createElement("button");
  clearButton.type = "button";
  clearButton.className = "slot-clear-button";
  clearButton.dataset.clearSlotId = slot.id;
  clearButton.disabled = !selectedSpell;
  clearButton.textContent = "Clear";
  clearButton.setAttribute("aria-label", `Clear ${describeSlot(slot)}`);

  row.append(card, clearButton);
  return row;
}

function buildSlotMenu(slot, filteredSpells) {
  const panel = document.createElement("div");
  panel.className = "slot-menu";
  panel.id = `slot-menu-${slot.id}`;

  const search = document.createElement("input");
  search.type = "search";
  search.className = "slot-search";
  search.dataset.slotSearchId = slot.id;
  search.placeholder = "Search spell names";
  search.value = state.slotSearchQueries.get(slot.id) ?? "";
  search.autocomplete = "off";
  search.setAttribute("aria-label", `Search spells for ${describeSlot(slot)}`);
  panel.appendChild(search);

  const summary = document.createElement("p");
  summary.className = "slot-search-summary";
  summary.textContent = `${filteredSpells.length} eligible spell${filteredSpells.length === 1 ? "" : "s"}`;
  panel.appendChild(summary);

  const list = document.createElement("div");
  list.className = "slot-options";

  if (filteredSpells.length === 0) {
    const empty = document.createElement("p");
    empty.className = "slot-options-empty";
    empty.textContent = "No eligible spells match this search.";
    list.appendChild(empty);
  } else {
    const selectedSpellId = state.selections.get(slot.id) ?? "";

    filteredSpells.forEach((spell) => {
      const option = document.createElement("button");
      option.type = "button";
      option.className = `slot-option${spell.id === selectedSpellId ? " is-selected" : ""}`;
      option.dataset.slotOptionId = slot.id;
      option.dataset.spellId = spell.id;

      const name = document.createElement("strong");
      name.className = "slot-option-name";
      name.textContent = spell.name;

      const meta = document.createElement("span");
      meta.className = "slot-option-meta";
      meta.textContent = `Circle ${spell.circle} | ${formatCastingSummary(spell.casting)}`;

      option.append(name, meta);
      list.appendChild(option);
    });
  }

  panel.appendChild(list);
  return panel;
}

function attachEvents() {
  document.addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof HTMLElement)) {
      return;
    }

    if (!target.closest(".slot-row")) {
      if (state.openSlotId) {
        state.openSlotId = null;
        renderGrid();
      }
    }
  });

  elements.grid?.addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof HTMLElement)) {
      return;
    }

    const clearButton = target.closest("[data-clear-slot-id]");
    if (clearButton instanceof HTMLElement) {
      const slotId = clearButton.dataset.clearSlotId;
      if (slotId) {
        clearSlot(slotId);
      }
      return;
    }

    const option = target.closest("[data-slot-option-id]");
    if (option instanceof HTMLElement) {
      const slotId = option.dataset.slotOptionId;
      const spellId = option.dataset.spellId;
      if (slotId && spellId) {
        assignSpellToSlot(slotId, spellId);
      }
      return;
    }

    const trigger = target.closest("[data-slot-trigger-id]");
    if (trigger instanceof HTMLElement) {
      const slotId = trigger.dataset.slotTriggerId;
      if (slotId) {
        toggleSlotMenu(slotId);
      }
      return;
    }

    const slotCard = target.closest("[data-slot-id]");
    if (slotCard instanceof HTMLElement) {
      const slotId = slotCard.dataset.slotId;
      if (slotId) {
        state.activeSlotId = slotId;
        syncHighlightedSpell();
        renderDetails();
        renderGrid();
      }
    }
  });

  elements.grid?.addEventListener("focusin", (event) => {
    const target = event.target;
    if (!(target instanceof HTMLElement)) {
      return;
    }

    const slotCard = target.closest("[data-slot-id]");
    if (!(slotCard instanceof HTMLElement)) {
      return;
    }

    const slotId = slotCard.dataset.slotId;
    if (!slotId) {
      return;
    }

    state.activeSlotId = slotId;
    syncHighlightedSpell();
    renderDetails();
    renderGrid();
  });

  elements.grid?.addEventListener("input", (event) => {
    const target = event.target;
    if (!(target instanceof HTMLInputElement)) {
      return;
    }

    const slotId = target.dataset.slotSearchId;
    if (!slotId) {
      return;
    }

    state.slotSearchQueries.set(slotId, target.value);
    syncHighlightedSpell();
    renderGrid();
    renderDetails();
  });

  elements.grid?.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && state.openSlotId) {
      state.openSlotId = null;
      renderGrid();
    }
  });

  elements.resetButton?.addEventListener("click", () => {
    state.slots.forEach((slot) => {
      state.selections.set(slot.id, "");
      state.slotSearchQueries.set(slot.id, "");
    });
    state.activeSlotId = state.slots[0]?.id ?? null;
    state.openSlotId = null;
    syncHighlightedSpell();
    validateAndRender();
  });
}

function toggleSlotMenu(slotId) {
  state.activeSlotId = slotId;
  state.openSlotId = state.openSlotId === slotId ? null : slotId;
  syncHighlightedSpell();
  renderGrid();
  renderDetails();

  if (state.openSlotId) {
    requestAnimationFrame(() => {
      const input = elements.grid?.querySelector(`[data-slot-search-id="${slotId}"]`);
      if (input instanceof HTMLInputElement) {
        input.focus();
        input.select();
      }
    });
  }
}

function clearSlot(slotId) {
  if (!state.slotsById.has(slotId)) {
    return;
  }

  state.selections.set(slotId, "");
  state.activeSlotId = slotId;
  state.openSlotId = null;
  syncHighlightedSpell();
  validateAndRender();
}

function assignSpellToSlot(slotId, spellId) {
  const slot = state.slotsById.get(slotId);
  const spell = state.spellsById.get(spellId);
  if (!slot || !spell || spell.circle > slot.circle) {
    return;
  }

  state.selections.set(slotId, spellId);
  state.activeSlotId = slotId;
  state.openSlotId = null;
  state.highlightedSpellId = spellId;
  validateAndRender();
}

function getActiveSlot() {
  const slotId = state.activeSlotId ?? state.slots[0]?.id;
  if (!slotId) {
    return null;
  }
  return state.slotsById.get(slotId) ?? null;
}

function getSelectedSpellForSlot(slotId) {
  const spellId = state.selections.get(slotId) ?? "";
  return spellId ? state.spellsById.get(spellId) ?? null : null;
}

function getEligibleSpellsForSlot(slot) {
  return state.spells.filter((spell) => spell.circle <= slot.circle);
}

function getFilteredSpellsForSlot(slot) {
  const query = (state.slotSearchQueries.get(slot.id) ?? "").trim().toLowerCase();
  const selectedSpellId = state.selections.get(slot.id) ?? "";

  return getEligibleSpellsForSlot(slot)
    .filter((spell) => !query || spell.name.toLowerCase().includes(query))
    .sort((left, right) => {
      const leftSelected = left.id === selectedSpellId ? 1 : 0;
      const rightSelected = right.id === selectedSpellId ? 1 : 0;
      if (leftSelected !== rightSelected) {
        return rightSelected - leftSelected;
      }
      return left.name.localeCompare(right.name);
    });
}

function syncHighlightedSpell() {
  const activeSlot = getActiveSlot();
  if (!activeSlot) {
    state.highlightedSpellId = null;
    return;
  }

  const selectedSpellId = state.selections.get(activeSlot.id) ?? "";
  const filteredSpells = getFilteredSpellsForSlot(activeSlot);

  if (selectedSpellId && filteredSpells.some((spell) => spell.id === selectedSpellId)) {
    state.highlightedSpellId = selectedSpellId;
    return;
  }

  if (state.highlightedSpellId && filteredSpells.some((spell) => spell.id === state.highlightedSpellId)) {
    return;
  }

  state.highlightedSpellId = filteredSpells[0]?.id ?? (selectedSpellId || null);
}

function validateAndRender() {
  const validation = validateBuild();

  renderGrid();
  setStatus(validation.status, validation.note, validation.problems);
  renderPathSummary(validation.pathSelections);
  renderSpellCounts(validation.selectedCounts, validation.selectedTotal);
  renderDetails();
}

function validateBuild() {
  const selectedEntries = [];
  const problems = [];
  const pathSelections = Object.fromEntries(PATH_CONFIGS.map((path) => [path.id, []]));

  state.slots.forEach((slot) => {
    const selectedSpellId = state.selections.get(slot.id) ?? "";
    if (!selectedSpellId) {
      return;
    }

    const spell = state.spellsById.get(selectedSpellId);
    if (!spell) {
      problems.push(`${describeSlot(slot)} has an unknown spell selection.`);
      return;
    }

    selectedEntries.push({ slot, spell });
    pathSelections[slot.pathId].push(spell);

    if (spell.circle > slot.circle) {
      problems.push(`${describeSlot(slot)} cannot take ${spell.name} because it requires Circle ${spell.circle}.`);
    }
  });

  const selectedCounts = new Map();
  selectedEntries.forEach(({ spell }) => {
    selectedCounts.set(spell.id, (selectedCounts.get(spell.id) ?? 0) + 1);
  });

  const selectedTotal = selectedEntries.length;
  const emptySlots = state.slots.length - selectedTotal;

  let status = "Legal";
  if (problems.length > 0) {
    status = "Invalid";
  } else if (emptySlots > 0) {
    status = "Incomplete";
  }

  let note = `Selected ${selectedTotal} of ${state.slots.length} slots.`;
  if (status === "Invalid") {
    note = `${problems.length} issue${problems.length === 1 ? "" : "s"} found.`;
  } else if (status === "Incomplete") {
    note = `${emptySlots} slot${emptySlots === 1 ? "" : "s"} still empty.`;
  } else {
    note = "All slots are filled and legal.";
  }

  return {
    status,
    note,
    problems,
    pathSelections,
    selectedCounts,
    selectedTotal
  };
}

function setStatus(status, note, problems) {
  if (elements.statusBadge) {
    elements.statusBadge.textContent = status;
    elements.statusBadge.className = `status-badge status-${status.toLowerCase()}`;
  }

  if (elements.statusNote) {
    elements.statusNote.textContent = note;
  }

  if (!elements.statusProblems) {
    return;
  }

  elements.statusProblems.innerHTML = "";

  if (problems.length === 0) {
    const item = document.createElement("li");
    item.textContent = "No issues right now.";
    elements.statusProblems.appendChild(item);
    return;
  }

  problems.forEach((problem) => {
    const item = document.createElement("li");
    item.textContent = problem;
    elements.statusProblems.appendChild(item);
  });
}

function renderPathSummary(pathSelections) {
  if (!elements.pathSummary) {
    return;
  }

  elements.pathSummary.innerHTML = "";

  PATH_CONFIGS.forEach((path) => {
    const selected = pathSelections[path.id] ?? [];
    const item = document.createElement("li");
    item.textContent = `${path.label}: ${selected.length}/${path.maxCircle} selected`;
    elements.pathSummary.appendChild(item);
  });
}

function renderSpellCounts(selectedCounts, selectedTotal) {
  if (!elements.spellCounts) {
    return;
  }

  elements.spellCounts.innerHTML = "";

  const totalItem = document.createElement("li");
  totalItem.textContent = `Total selected spells: ${selectedTotal}/${state.slots.length}`;
  elements.spellCounts.appendChild(totalItem);

  const duplicated = Array.from(selectedCounts.entries())
    .filter(([, count]) => count > 1)
    .sort((left, right) => right[1] - left[1]);

  if (duplicated.length === 0) {
    const item = document.createElement("li");
    item.textContent = "No duplicates selected.";
    elements.spellCounts.appendChild(item);
    return;
  }

  duplicated.forEach(([spellId, count]) => {
    const item = document.createElement("li");
    item.textContent = `${getSpellDisplayName(spellId)}: ${count} copies`;
    elements.spellCounts.appendChild(item);
  });
}

function renderDetails() {
  if (!elements.detailsContent || !elements.detailsTitle || !elements.detailsSummary) {
    return;
  }

  const slot = getActiveSlot();
  elements.detailsTitle.textContent = slot ? `Spell Details for ${describeSlot(slot)}` : "Spell Details";

  if (!slot) {
    elements.detailsSummary.textContent = "No slot selected.";
    elements.detailsContent.innerHTML = "<p>No slot selected.</p>";
    return;
  }

  const spell = getSpellForDetails(slot);
  const eligibleCount = getEligibleSpellsForSlot(slot).length;
  const visibleCount = getFilteredSpellsForSlot(slot).length;
  elements.detailsSummary.textContent = `${visibleCount} of ${eligibleCount} eligible spells visible in this slot menu.`;

  if (!spell) {
    elements.detailsContent.innerHTML = `
      <p><strong>${escapeHtml(describeSlot(slot))}</strong></p>
      <p>No spell selected for this slot yet.</p>
    `;
    return;
  }

  const isAssigned = (state.selections.get(slot.id) ?? "") === spell.id;
  const metadataHtml = renderCastingDetails(spell.casting);

  elements.detailsContent.innerHTML = `
    <h3>${escapeHtml(spell.name)}</h3>
    <p class="detail-meta">Slot: ${escapeHtml(describeSlot(slot))}</p>
    <p class="detail-meta">Spell Circle: ${spell.circle}</p>
    <p class="detail-meta">State: ${isAssigned ? "Selected in this slot" : "Preview from search results"}</p>
    ${metadataHtml}
    <p class="detail-meta"><strong>Description</strong></p>
    <pre class="spell-details-body">${escapeHtml(spell.description || "No description available.")}</pre>
  `;
}

function getSpellForDetails(slot) {
  const highlightedSpell = state.highlightedSpellId
    ? state.spellsById.get(state.highlightedSpellId) ?? null
    : null;

  if (highlightedSpell && highlightedSpell.circle <= slot.circle) {
    return highlightedSpell;
  }

  return getSelectedSpellForSlot(slot.id);
}

function formatCastingSummary(casting) {
  const pieces = [];
  if (casting.uses) {
    pieces.push(`Uses: ${casting.uses}`);
  }
  if (casting.verbal) {
    pieces.push(`Verbal: ${casting.verbal}`);
  }
  if (casting.material) {
    pieces.push(`Material`);
  }
  if (casting.active) {
    pieces.push(`Active`);
  }
  if (casting.caveats.length > 0) {
    pieces.push(`Caveats: ${casting.caveats.join(", ")}`);
  }
  return pieces.length > 0 ? pieces.join(" | ") : "No casting metadata";
}

function renderCastingDetails(casting) {
  const fields = [
    ["Uses", casting.uses],
    ["Verbal", casting.verbal],
    ["Material", casting.material],
    ["Active", casting.active],
    ["Caveats", casting.caveats.join(", ")]
  ].filter(([, value]) => value);

  if (fields.length === 0) {
    return '<p class="detail-meta">No casting metadata available.</p>';
  }

  return fields
    .map(([label, value]) => `<p class="detail-meta"><strong>${escapeHtml(label)}:</strong> ${escapeHtml(value)}</p>`)
    .join("");
}

function describeSlot(slot) {
  return `${slot.pathLabel} Circle ${slot.circle}`;
}

function getSpellDisplayName(spellId) {
  const spell = state.spellsById.get(spellId);
  if (spell) {
    return spell.name;
  }
  return spellId
    .split("-")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function showLoadError(message) {
  setStatus("Invalid", message, [message]);

  if (elements.grid) {
    elements.grid.innerHTML = `<p class="load-error">${escapeHtml(message)}</p>`;
  }

  if (elements.pathSummary) {
    elements.pathSummary.innerHTML = "";
  }
  if (elements.spellCounts) {
    elements.spellCounts.innerHTML = "";
  }
  if (elements.detailsSummary) {
    elements.detailsSummary.textContent = message;
  }
  if (elements.detailsContent) {
    elements.detailsContent.innerHTML = "<p>Spell details are unavailable until the catalog loads.</p>";
  }
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}
