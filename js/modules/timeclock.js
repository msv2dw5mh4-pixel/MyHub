import { getAll, getOne, putOne } from "../core/db.js";
import { escapeHtml, formatDate, todayISO, uid, openModal, closeModal } from "../core/ui.js";

const PREFIX = "timeclock_day_";
const CONFIG_ID = "timeclock_config";
let liveTimer = null;

function nowIso() {
  return new Date().toISOString();
}

function dayId(date) {
  return `${PREFIX}${date}`;
}

function localDate(date) {
  return new Date(`${date}T12:00:00`);
}

function localTime(value) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("fr-FR", {
    hour: "2-digit",
    minute: "2-digit"
  }).format(new Date(value));
}

function localDateTime(date, time) {
  if (!date || !time) return null;
  return new Date(`${date}T${time}:00`).toISOString();
}

function timeInputValue(value) {
  if (!value) return "";
  const date = new Date(value);
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

function durationMs(start, end) {
  if (!start || !end) return 0;
  const a = new Date(start).getTime();
  const b = new Date(end).getTime();
  if (!Number.isFinite(a) || !Number.isFinite(b) || b <= a) return 0;
  return b - a;
}

function humanDuration(ms) {
  const totalMinutes = Math.max(0, Math.round(ms / 60000));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return hours ? `${hours} h ${String(minutes).padStart(2, "0")}` : `${minutes} min`;
}

function decimalHours(ms) {
  return Math.round((ms / 3600000) * 100) / 100;
}

function lastKnownTime(day) {
  const values = [
    day?.arrivedAt,
    day?.departedAt,
    ...(day?.segments || []).flatMap(row => [row.start, row.end]),
    ...(day?.pauses || []).flatMap(row => [row.start, row.end])
  ].filter(Boolean);

  if (!values.length) return null;
  return values.sort((a, b) => new Date(a) - new Date(b)).at(-1);
}

function effectiveEnd(value, day, type) {
  if (value) return value;
  if (day?.date === todayISO()) {
    if (type === "work" && day.status === "working") return nowIso();
    if (type === "pause" && day.status === "paused") return nowIso();
  }
  return null;
}

function workMs(day) {
  return (day?.segments || []).reduce((sum, segment) => {
    return sum + durationMs(segment.start, effectiveEnd(segment.end, day, "work"));
  }, 0);
}

function pauseMs(day) {
  return (day?.pauses || []).reduce((sum, pause) => {
    return sum + durationMs(pause.start, effectiveEnd(pause.end, day, "pause"));
  }, 0);
}

function amplitudeMs(day) {
  if (!day?.arrivedAt) return 0;
  const end = day.departedAt || (day.date === todayISO() ? nowIso() : lastKnownTime(day));
  return durationMs(day.arrivedAt, end);
}

function normalizeDayFromSegments(day) {
  const segments = [...(day?.segments || [])]
    .filter(segment => segment?.start)
    .sort((a, b) => new Date(a.start) - new Date(b.start));

  const starts = segments.map(segment => segment.start).filter(Boolean);
  const ends = segments.map(segment => segment.end).filter(Boolean);

  return {
    ...day,
    segments,
    arrivedAt: starts[0] || day?.arrivedAt || null,
    departedAt: day?.status === "finished"
      ? (ends.sort((a, b) => new Date(a) - new Date(b)).at(-1) || day?.departedAt || null)
      : day?.departedAt || null
  };
}

function segmentsOverlap(aStart, aEnd, bStart, bEnd) {
  if (!aStart || !aEnd || !bStart || !bEnd) return false;
  return new Date(aStart) < new Date(bEnd) && new Date(bStart) < new Date(aEnd);
}


function subtractPeriodFromPauses(pauses = [], start, end) {
  const startMs = new Date(start).getTime();
  const endMs = new Date(end).getTime();
  const result = [];

  for (const pause of pauses) {
    if (!pause?.start || !pause?.end) {
      result.push(pause);
      continue;
    }

    const pauseStart = new Date(pause.start).getTime();
    const pauseEnd = new Date(pause.end).getTime();

    if (endMs <= pauseStart || startMs >= pauseEnd) {
      result.push(pause);
      continue;
    }

    // La période manuelle recouvre le début / milieu / fin d'une pause :
    // on conserve uniquement les morceaux de pause réellement restants.
    if (startMs > pauseStart) {
      result.push({
        ...pause,
        id: uid("timeclock_pause"),
        end: start
      });
    }

    if (endMs < pauseEnd) {
      result.push({
        ...pause,
        id: uid("timeclock_pause"),
        start: end
      });
    }
  }

  return result.sort((a, b) => new Date(a.start) - new Date(b.start));
}

function validateNoWorkOverlap(segments = []) {
  const sorted = [...segments]
    .filter(segment => segment?.start && segment?.end)
    .sort((a, b) => new Date(a.start) - new Date(b.start));

  for (let i = 1; i < sorted.length; i += 1) {
    if (segmentsOverlap(
      sorted[i - 1].start,
      sorted[i - 1].end,
      sorted[i].start,
      sorted[i].end
    )) {
      return false;
    }
  }

  return true;
}

function dayStatusLabel(day) {
  if (!day) return "Pas encore pointé";
  if (day.status === "working") return "En travail";
  if (day.status === "paused") return "En pause";
  if (day.status === "finished") return "Journée terminée";
  return "Pas encore pointé";
}

function dayStatusClass(day) {
  if (!day) return "idle";
  return day.status || "idle";
}

async function getConfig() {
  const row = await getOne("moduleData", CONFIG_ID).catch(() => null);
  return {
    id: CONFIG_ID,
    module: "timeclock",
    type: "config",
    lastLabel: row?.lastLabel || "Travail"
  };
}

async function saveLastLabel(label) {
  const clean = String(label || "").trim() || "Travail";
  await putOne("moduleData", {
    id: CONFIG_ID,
    module: "timeclock",
    type: "config",
    lastLabel: clean,
    updatedAt: nowIso()
  });
  return clean;
}

async function getDays() {
  return (await getAll("moduleData"))
    .filter(row => row?.module === "timeclock" && row?.type === "day")
    .sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
}

async function getToday() {
  return getOne("moduleData", dayId(todayISO())).catch(() => null);
}

function weekBounds(date = todayISO()) {
  const d = localDate(date);
  const dow = d.getDay();
  const delta = dow === 0 ? -6 : 1 - dow;
  const monday = new Date(d);
  monday.setDate(d.getDate() + delta);
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);

  const toIso = value => {
    const offset = value.getTimezoneOffset();
    return new Date(value.getTime() - offset * 60000).toISOString().slice(0, 10);
  };

  return { start: toIso(monday), end: toIso(sunday) };
}

function monthBounds(date = todayISO()) {
  const d = localDate(date);
  const start = new Date(d.getFullYear(), d.getMonth(), 1, 12);
  const end = new Date(d.getFullYear(), d.getMonth() + 1, 0, 12);

  const toIso = value => {
    const offset = value.getTimezoneOffset();
    return new Date(value.getTime() - offset * 60000).toISOString().slice(0, 10);
  };

  return { start: toIso(start), end: toIso(end) };
}

function totalBetween(days, start, end) {
  return days
    .filter(day => day.date >= start && day.date <= end)
    .reduce((sum, day) => sum + workMs(day), 0);
}

function groupedLabels(days, start, end) {
  const map = new Map();

  for (const day of days.filter(row => row.date >= start && row.date <= end)) {
    for (const segment of day.segments || []) {
      const endValue = effectiveEnd(segment.end, day, "work");
      const ms = durationMs(segment.start, endValue);
      if (!ms) continue;
      const label = String(segment.label || "Travail").trim() || "Travail";
      map.set(label, (map.get(label) || 0) + ms);
    }
  }

  return [...map.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([label, ms]) => ({ label, ms }));
}

async function punch(label, expected = null) {
  const date = todayISO();
  const current = await getOne("moduleData", dayId(date));
  if(expected&&(expected.date!==date||expected.status!==(current?.status||"idle")||expected.updatedAt!==(current?.updatedAt||null)))throw new Error("Le pointage a changé. Rouvre la badgeuse.");
  if(current?.status==="finished")throw new Error("Journée déjà terminée. Ajoute une période manuelle pour la compléter.");
  const time = nowIso();
  const cleanLabel = await saveLastLabel(label);

  if (!current) {
    const day = {
      id: dayId(date),
      module: "timeclock",
      type: "day",
      date,
      status: "working",
      arrivedAt: time,
      departedAt: null,
      segments: [{
        id: uid("timeclock_work"),
        label: cleanLabel,
        start: time,
        end: null
      }],
      pauses: [],
      createdAt: time,
      updatedAt: time
    };
    await putOne("moduleData", day);
    return day;
  }

  if (current.status === "working") {
    const segments = [...(current.segments || [])];
    const index = segments.findLastIndex(segment => !segment.end);
    if (index >= 0) segments[index] = { ...segments[index], end: time };

    const next = {
      ...current,
      status: "paused",
      segments,
      pauses: [
        ...(current.pauses || []),
        { id: uid("timeclock_pause"), start: time, end: null }
      ],
      updatedAt: time
    };
    await putOne("moduleData", next);
    return next;
  }

  if (current.status === "paused") {
    if ((current.segments || []).length >= 3) {
      alert("Cette journée contient déjà 3 périodes de travail. Termine la journée ou corrige une période existante.");
      return current;
    }

    const pauses = [...(current.pauses || [])];
    const index = pauses.findLastIndex(pause => !pause.end);
    if (index >= 0) pauses[index] = { ...pauses[index], end: time };

    const next = {
      ...current,
      status: "working",
      pauses,
      segments: [
        ...(current.segments || []),
        {
          id: uid("timeclock_work"),
          label: cleanLabel,
          start: time,
          end: null
        }
      ],
      updatedAt: time
    };
    await putOne("moduleData", next);
    return next;
  }

  return current;
}

async function finishDay(expected = null) {
  const date=todayISO();
  const day = await getOne("moduleData",dayId(date));
  if(expected&&(expected.date!==date||expected.status!==(day?.status||"idle")||expected.updatedAt!==(day?.updatedAt||null)))throw new Error("Le pointage a changé. Rouvre la badgeuse.");
  if (!day || day.status === "finished") return day;

  const time = nowIso();
  const segments = [...(day.segments || [])];
  const pauses = [...(day.pauses || [])];

  if (day.status === "working") {
    const index = segments.findLastIndex(segment => !segment.end);
    if (index >= 0) segments[index] = { ...segments[index], end: time };
  }

  if (day.status === "paused") {
    const index = pauses.findLastIndex(pause => !pause.end);
    if (index >= 0) pauses[index] = { ...pauses[index], end: time };
  }

  const next = {
    ...day,
    status: "finished",
    departedAt: time,
    segments,
    pauses,
    updatedAt: time
  };

  await putOne("moduleData", next);
  return next;
}

async function changeLabelNow(label) {
  const day = await getToday();
  if (!day || day.status !== "working") return;

  const cleanLabel = await saveLastLabel(label);
  const segments = [...(day.segments || [])];
  const currentIndex = segments.findLastIndex(segment => !segment.end);
  if (currentIndex < 0) return;

  const current = segments[currentIndex];
  if ((current.label || "Travail").trim() === cleanLabel) return;

  const time = nowIso();
  segments[currentIndex] = { ...current, end: time };
  segments.push({
    id: uid("timeclock_work"),
    label: cleanLabel,
    start: time,
    end: null
  });

  await putOne("moduleData", {
    ...day,
    segments,
    updatedAt: time
  });
}

function renderTimeline(day) {
  if (!day) return `<div class="timeclock-empty">Aucun pointage aujourd’hui.</div>`;

  const rows = [];

  for (const segment of day.segments || []) {
    rows.push({
      at: segment.start,
      icon: "▶",
      title: segment.label || "Travail",
      detail: `${localTime(segment.start)} → ${localTime(effectiveEnd(segment.end, day, "work"))}`,
      duration: humanDuration(durationMs(segment.start, effectiveEnd(segment.end, day, "work"))),
      type: "work"
    });
  }

  for (const pause of day.pauses || []) {
    rows.push({
      at: pause.start,
      icon: "Ⅱ",
      title: "Pause",
      detail: `${localTime(pause.start)} → ${localTime(effectiveEnd(pause.end, day, "pause"))}`,
      duration: humanDuration(durationMs(pause.start, effectiveEnd(pause.end, day, "pause"))),
      type: "pause"
    });
  }

  return rows
    .sort((a, b) => new Date(a.at) - new Date(b.at))
    .map(row => `
      <div class="timeclock-timeline-row ${row.type}">
        <span class="timeclock-timeline-icon">${row.icon}</span>
        <div>
          <strong>${escapeHtml(row.title)}</strong>
          <small>${row.detail}</small>
        </div>
        <b>${row.duration}</b>
      </div>
    `).join("");
}

function historyRow(day) {
  return `
    <button class="timeclock-history-row" data-timeclock-day="${day.id}">
      <div>
        <strong>${formatDate(day.date)}</strong>
        <small>${localTime(day.arrivedAt)} → ${localTime(day.departedAt || lastKnownTime(day))}</small>
      </div>
      <div>
        <b>${humanDuration(workMs(day))}</b>
        <small>${(day.segments || []).length} temps · ${(day.pauses || []).length} pause${(day.pauses || []).length > 1 ? "s" : ""}</small>
      </div>
    </button>
  `;
}

function currentAction(day) {
  if (day?.status === "finished") return {label:"Journée terminée",hint:"Ajoute une période manuelle si nécessaire.",className:"limit",disabled:true};
  if (!day) {
    return {
      label: "Pointer mon arrivée",
      hint: "Le premier clic démarre ta journée.",
      className: "arrival",
      disabled: false
    };
  }

  if (day.status === "working") {
    return {
      label: "Début de pause",
      hint: "Le clic ferme le temps de travail en cours.",
      className: "pause",
      disabled: false
    };
  }

  if ((day.segments || []).length >= 3) {
    return {
      label: "3 périodes atteintes",
      hint: "Termine ta journée ou corrige les périodes existantes.",
      className: "limit",
      disabled: true
    };
  }

  return {
    label: "Reprendre le travail",
    hint: "Le clic termine la pause et démarre un nouveau temps.",
    className: "resume",
    disabled: false
  };
}

function elapsedClock(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  return [Math.floor(total / 3600), Math.floor(total / 60) % 60, total % 60].map(n=>String(n).padStart(2,"0")).join(":");
}

function startLiveRefresh(container) {
  if (liveTimer) clearInterval(liveTimer);
  liveTimer = setInterval(() => {
    if (!document.body.contains(container) || !container.querySelector(".timeclock-module")) {
      clearInterval(liveTimer);
      liveTimer = null;
      return;
    }

    const clock = container.querySelector("#timeclock-live-clock");
    if (clock) {
      clock.textContent = new Intl.DateTimeFormat("fr-FR", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit"
      }).format(new Date());
    }

    const elapsed = container.querySelector("#timeclock-live-work");
    const dayData = container._timeclockCurrentDay;
    if (elapsed && dayData) elapsed.textContent = elapsedClock(workMs(dayData));
  }, 1000);
}

async function showManualPeriodModal(container, presetDate = "", lockDate = false) {
  const fixedDate = presetDate || "";
  const dateBounds = lockDate && fixedDate
    ? `min="${escapeHtml(fixedDate)}" max="${escapeHtml(fixedDate)}"`
    : `max="${escapeHtml(todayISO())}"`;

  openModal(`
    <div class="modal-head">
      <div>
        <p class="eyebrow">BADGEUSE</p>
        <h2>Ajouter une période</h2>
      </div>
      <button class="icon-btn" id="timeclock-manual-close">×</button>
    </div>

    <form class="form-grid" id="timeclock-manual-form">
      <div class="field">
        <label for="timeclock-manual-date">Date</label>
        <input id="timeclock-manual-date" type="date" name="date"
          value="${escapeHtml(fixedDate)}" ${dateBounds} required>
      </div>

      <div class="field">
        <label for="timeclock-manual-label">Nom du temps <span aria-hidden="true">*</span></label>
        <input id="timeclock-manual-label" name="label" maxlength="80"
          value="" placeholder="Ex : IWS, TMA, Réunion…" required>
      </div>

      <div class="row">
        <div class="field">
          <label for="timeclock-manual-start">Début</label>
          <input id="timeclock-manual-start" type="time" name="start" required>
        </div>
        <div class="field">
          <label for="timeclock-manual-end">Fin</label>
          <input id="timeclock-manual-end" type="time" name="end" required>
        </div>
      </div>

      <div class="timeclock-manual-note" id="timeclock-manual-note">
        Maximum 3 périodes par journée. Aucun chevauchement entre deux périodes de travail.
      </div>

      <div class="actions">
        <button type="button" class="ghost-btn" id="timeclock-manual-cancel">Annuler</button>
        <button class="primary-btn" type="submit">Ajouter la période</button>
      </div>
    </form>
  `);

  document.querySelector("#timeclock-manual-close")?.addEventListener("click", closeModal);
  document.querySelector("#timeclock-manual-cancel")?.addEventListener("click", closeModal);

  document.querySelector("#timeclock-manual-form")?.addEventListener("submit", async event => {
    event.preventDefault();

    const fd = new FormData(event.currentTarget);
    const date = String(fd.get("date") || "").trim();
    const label = String(fd.get("label") || "").trim();
    const startValue = String(fd.get("start") || "");
    const endValue = String(fd.get("end") || "");

    if (!date || !label || !startValue || !endValue) {
      alert("La date, le nom du temps, l’heure de début et l’heure de fin sont obligatoires.");
      return;
    }

    if (date > todayISO()) {
      alert("Tu ne peux pas ajouter une période dans le futur.");
      return;
    }

    const start = localDateTime(date, startValue);
    const end = localDateTime(date, endValue);

    if (!start || !end || new Date(end) <= new Date(start)) {
      alert("L’heure de fin doit être postérieure à l’heure de début.");
      return;
    }

    const existing = await getOne("moduleData", dayId(date)).catch(() => null);
    const existingSegments = existing?.segments || [];

    if (existingSegments.length >= 3) {
      alert("Cette journée contient déjà 3 périodes de travail. Tu peux modifier une période existante, mais pas en ajouter une quatrième.");
      return;
    }

    const overlap = existingSegments.some(segment => {
      const segmentEnd = segment.end || (
        existing?.status === "working" && date === todayISO()
          ? nowIso()
          : null
      );
      return segmentsOverlap(start, end, segment.start, segmentEnd);
    });

    if (overlap) {
      alert("Impossible d’ajouter cette période : elle chevauche une période de travail déjà enregistrée.");
      return;
    }

    const now = nowIso();
    const base = existing || {
      id: dayId(date),
      module: "timeclock",
      type: "day",
      date,
      status: "finished",
      arrivedAt: start,
      departedAt: end,
      segments: [],
      pauses: [],
      createdAt: now,
      updatedAt: now
    };

    const nextSegments = [
      ...(base.segments || []),
      {
        id: uid("timeclock_work"),
        label,
        start,
        end,
        manual: true
      }
    ].sort((a, b) => new Date(a.start) - new Date(b.start));

    const nextPauses = subtractPeriodFromPauses(base.pauses || [], start, end);

    const next = normalizeDayFromSegments({
      ...base,
      segments: nextSegments,
      pauses: nextPauses,
      updatedAt: now
    });

    if (date !== todayISO() || next.status === "finished") {
      const lastEnd = next.segments
        .map(segment => segment.end)
        .filter(Boolean)
        .sort((a, b) => new Date(a) - new Date(b))
        .at(-1);

      next.departedAt = lastEnd || next.departedAt || null;
      next.status = "finished";
    }

    await putOne("moduleData", next);
    closeModal();
    await renderTimeclock(container);
    window.dispatchEvent(new CustomEvent("myhub:data-changed"));
  });

  setTimeout(() => {
    const target = fixedDate
      ? document.querySelector("#timeclock-manual-label")
      : document.querySelector("#timeclock-manual-date");
    target?.focus();
  }, 0);
}


async function showDayEditor(day, container) {
  const segments = day.segments || [];
  const pauses = day.pauses || [];

  openModal(`
    <div class="modal-head">
      <div>
        <p class="eyebrow">BADGEUSE</p>
        <h2>${escapeHtml(formatDate(day.date))}</h2>
      </div>
      <button class="icon-btn" id="timeclock-edit-close">×</button>
    </div>

    <form class="form-grid" id="timeclock-edit-form">
      <div class="timeclock-day-open-actions">
        <div>
          <strong>${segments.length} période${segments.length > 1 ? "s" : ""} de travail</strong>
          <span>Maximum 3 périodes par journée.</span>
        </div>
        <button type="button" class="ghost-btn" id="timeclock-edit-add-period"
          ${segments.length >= 3 ? "disabled" : ""}>
          ${segments.length >= 3 ? "3 périodes max" : "+ Ajouter une période"}
        </button>
      </div>

      <div class="timeclock-edit-section">
        <strong>Temps de travail</strong>
        ${segments.length ? segments.map((segment, index) => `
          <div class="timeclock-edit-row">
            <div class="field timeclock-edit-label">
              <label>Nom</label>
              <input name="segmentLabel_${index}" maxlength="80" value="${escapeHtml(segment.label || "")}" required>
            </div>
            <div class="field">
              <label>Début</label>
              <input type="time" name="segmentStart_${index}" value="${timeInputValue(segment.start)}" required>
            </div>
            <div class="field">
              <label>Fin</label>
              <input type="time" name="segmentEnd_${index}" value="${timeInputValue(segment.end)}">
            </div>
          </div>
        `).join("") : `<p class="muted">Aucun temps de travail.</p>`}
      </div>

      <div class="timeclock-edit-section">
        <strong>Pauses</strong>
        ${pauses.length ? pauses.map((pause, index) => `
          <div class="timeclock-edit-row pause">
            <div class="field">
              <label>Début</label>
              <input type="time" name="pauseStart_${index}" value="${timeInputValue(pause.start)}" required>
            </div>
            <div class="field">
              <label>Fin</label>
              <input type="time" name="pauseEnd_${index}" value="${timeInputValue(pause.end)}">
            </div>
          </div>
        `).join("") : `<p class="muted">Aucune pause.</p>`}
      </div>

      <div class="actions">
        <button type="button" class="ghost-btn" id="timeclock-edit-cancel">Annuler</button>
        <button class="primary-btn" type="submit">Enregistrer les corrections</button>
      </div>
    </form>
  `);

  document.querySelector("#timeclock-edit-close")?.addEventListener("click", closeModal);
  document.querySelector("#timeclock-edit-cancel")?.addEventListener("click", closeModal);

  document.querySelector("#timeclock-edit-add-period")?.addEventListener("click", () => {
    closeModal();
    showManualPeriodModal(container, day.date, true);
  });

  document.querySelector("#timeclock-edit-form")?.addEventListener("submit", async event => {
    event.preventDefault();
    const fd = new FormData(event.currentTarget);

    const nextSegments = segments.map((segment, index) => ({
      ...segment,
      label: String(fd.get(`segmentLabel_${index}`) || "").trim(),
      start: localDateTime(day.date, String(fd.get(`segmentStart_${index}`) || "")),
      end: localDateTime(day.date, String(fd.get(`segmentEnd_${index}`) || ""))
    }));

    const nextPauses = pauses.map((pause, index) => ({
      ...pause,
      start: localDateTime(day.date, String(fd.get(`pauseStart_${index}`) || "")),
      end: localDateTime(day.date, String(fd.get(`pauseEnd_${index}`) || ""))
    }));

    if (nextSegments.some(segment => !segment.label)) {
      alert("Le nom de chaque période de travail est obligatoire.");
      return;
    }

    if (!validateNoWorkOverlap(nextSegments)) {
      alert("Deux périodes de travail ne peuvent pas se chevaucher.");
      return;
    }

    for (const row of [...nextSegments, ...nextPauses]) {
      if (row.start && row.end && new Date(row.end) <= new Date(row.start)) {
        alert("Une heure de fin doit être postérieure à son heure de début.");
        return;
      }
    }

    const firstStart = nextSegments.map(row => row.start).filter(Boolean).sort()[0] || day.arrivedAt;
    const allEnds = [
      ...nextSegments.map(row => row.end),
      ...nextPauses.map(row => row.end)
    ].filter(Boolean).sort();
    const lastEnd = allEnds.at(-1) || day.departedAt;

    await putOne("moduleData", {
      ...day,
      segments: nextSegments,
      pauses: nextPauses,
      arrivedAt: firstStart,
      departedAt: day.status === "finished" ? lastEnd : day.departedAt,
      updatedAt: nowIso()
    });

    closeModal();
    await renderTimeclock(container);
  });
}

export async function showQuickTimeclock(){
  const date=todayISO(),[day,config]=await Promise.all([getOne("moduleData",dayId(date)),getConfig()]);
  const action=currentAction(day),expected={date,status:day?.status||"idle",updatedAt:day?.updatedAt||null};
  const label=day?.status==="working"?(day.segments||[]).findLast(s=>!s.end)?.label||config.lastLabel:config.lastLabel;
  openModal(`<div class="modal-head"><h2>Pointage rapide</h2><button class="icon-btn" id="qc-close" aria-label="Fermer">×</button></div>
    <div class="qa-clock"><strong>${elapsedClock(day?workMs(day):0)}</strong><span>${escapeHtml(dayStatusLabel(day))}</span></div>
    <form class="form-grid" id="qc-form"><div class="field"><label for="qc-label">Nom du temps</label><input id="qc-label" maxlength="80" required value="${escapeHtml(label||"Travail")}" ${action.disabled||day?.status==="working"?"disabled":""}></div>
    <button class="primary-btn" id="qc-punch" type="submit" ${action.disabled?"disabled":""}>${escapeHtml(action.label)}</button>
    ${day&&day.status!=="finished"?'<button class="danger-btn" id="qc-finish" type="button">Terminer la journée</button>':""}
    <p class="muted" role="status" id="qc-status">${escapeHtml(action.hint)}</p></form><button class="ghost-btn" id="qc-full">Ouvrir la badgeuse</button>`);
  const root=document.getElementById("modal-root"),$=s=>root.querySelector(s),form=$("#qc-form"),status=$("#qc-status");
  let busy=false;
  $("#qc-close").onclick=closeModal;
  $("#qc-full").onclick=()=>{closeModal();window.dispatchEvent(new CustomEvent("myhub:navigate",{detail:"timeclock"}));};
  async function run(finish){
    if(busy)return;
    if(finish&&!confirm("Terminer ta journée maintenant ?"))return;
    busy=true;const buttons=[...form.querySelectorAll("button:not(:disabled)")];buttons.forEach(b=>b.disabled=true);
    try{
      if(finish)await finishDay(expected);else await punch($("#qc-label").value,expected);
      if(root.contains(form))closeModal();
      window.dispatchEvent(new CustomEvent("myhub:data-changed"));
    }catch(err){if(root.contains(form))status.textContent=err.message||"Pointage impossible.";}
    finally{busy=false;buttons.forEach(b=>b.disabled=false);}
  }
  form.onsubmit=event=>{event.preventDefault();if(!action.disabled)run(false);};
  $("#qc-finish")?.addEventListener("click",()=>run(true));
}

export async function renderTimeclock(container) {
  if (liveTimer) {
    clearInterval(liveTimer);
    liveTimer = null;
  }

  const [days, today, config] = await Promise.all([
    getDays(),
    getToday(),
    getConfig()
  ]);

  const week = weekBounds();
  const month = monthBounds();
  const action = currentAction(today);
  const currentLabel =
    today?.status === "working"
      ? (today.segments || []).findLast(segment => !segment.end)?.label || config.lastLabel
      : config.lastLabel;

  const todayTotal = today ? workMs(today) : 0;
  const weekTotal = totalBetween(days, week.start, week.end);
  const monthTotal = totalBetween(days, month.start, month.end);
  const monthLabels = groupedLabels(days, month.start, month.end);

  container._timeclockCurrentDay = today;

  container.innerHTML = `
    <section class="timeclock-module">
      <div class="timeclock-hero ${dayStatusClass(today)}">
        <div class="timeclock-current">
          <span>Temps travaillé aujourd’hui</span>
          <strong id="timeclock-live-work">${elapsedClock(todayTotal)}</strong>
          <span class="timeclock-state">${escapeHtml(dayStatusLabel(today))}</span>
          <small>${today?.arrivedAt ? `Arrivée ${localTime(today.arrivedAt)} · Pause ${humanDuration(pauseMs(today))}` : "Aucune arrivée enregistrée"}</small>
          <small>Heure actuelle : <span id="timeclock-live-clock">${new Intl.DateTimeFormat("fr-FR", {hour:"2-digit",minute:"2-digit",second:"2-digit"}).format(new Date())}</span></small>
        </div>
      </div>

      <section class="timeclock-punch-card">
        <div class="timeclock-manual-head">
          <div>
            <strong>Pointage</strong>
          </div>
          <button class="ghost-btn" id="timeclock-add-manual">+ Période manuelle</button>
        </div>

        <div class="field">
          <label for="timeclock-label">Nom du temps</label>
          <input id="timeclock-label" maxlength="80" value="${escapeHtml(currentLabel || "Travail")}" placeholder="Ex : IWS, TMA, Réunion, Administratif…">
        </div>

        <button class="timeclock-punch-btn ${action.className}" id="timeclock-punch" ${action.disabled ? "disabled" : ""}>
          <span>${action.label}</span>
          <small>${action.hint}</small>
        </button>

        ${today && today.status !== "finished" ? `
          <div class="timeclock-secondary-actions">
            ${today.status === "working" ? `<button class="ghost-btn" id="timeclock-change-label">Changer de temps maintenant</button>` : ""}
            <button class="danger-btn" id="timeclock-finish-day">Terminer la journée</button>
          </div>
        ` : ""}
      </section>

      <div class="timeclock-summary-grid">
        <article>
          <span>Aujourd’hui</span>
          <strong>${humanDuration(todayTotal)}</strong>
          <small>${today ? `${decimalHours(todayTotal).toLocaleString("fr-FR")} h` : "0 h"}</small>
        </article>
        <article>
          <span>Cette semaine</span>
          <strong>${humanDuration(weekTotal)}</strong>
          <small>${formatDate(week.start)} → ${formatDate(week.end)}</small>
        </article>
        <article>
          <span>Ce mois</span>
          <strong>${humanDuration(monthTotal)}</strong>
          <small>${decimalHours(monthTotal).toLocaleString("fr-FR")} h cumulées</small>
        </article>
      </div>

      ${today ? `
        <section class="timeclock-card">
          <div class="timeclock-section-head">
            <div>
              <h3>Aujourd’hui</h3>
              <p>Amplitude ${humanDuration(amplitudeMs(today))} · pauses ${humanDuration(pauseMs(today))}</p>
            </div>
            <div class="timeclock-section-actions">
              <button class="ghost-btn" id="timeclock-add-manual-today">+ Période</button>
              <button class="ghost-btn" id="timeclock-edit-today">Corriger</button>
            </div>
          </div>
          <div class="timeclock-timeline">${renderTimeline(today)}</div>
        </section>
      ` : ""}

      ${monthLabels.length ? `
        <section class="timeclock-card">
          <div class="timeclock-section-head">
            <div>
              <h3>Temps par nom · ce mois</h3>
              <p>Répartition de tes heures selon le nom donné à chaque temps.</p>
            </div>
          </div>
          <div class="timeclock-label-summary">
            ${monthLabels.map(row => `
              <div>
                <span>${escapeHtml(row.label)}</span>
                <strong>${humanDuration(row.ms)}</strong>
              </div>
            `).join("")}
          </div>
        </section>
      ` : ""}

      <section class="timeclock-card">
        <div class="timeclock-section-head">
          <div>
            <h3>Historique</h3>
            <p>Ouvre une journée pour la corriger ou lui ajouter une période.</p>
          </div>
          <button class="ghost-btn" id="timeclock-add-past-day">+ Ajouter une journée passée</button>
        </div>
        <div class="timeclock-history">
          ${days.length ? days.slice(0, 30).map(historyRow).join("") : `<div class="timeclock-empty">Ton historique apparaîtra ici après ton premier pointage.</div>`}
        </div>
      </section>

      <div class="timeclock-local-note">
        <strong>Indépendant et local</strong>
        <p>Les pointages restent sur cet appareil et sont inclus dans la sauvegarde et les bilans Construction Arc.</p>
      </div>
    </section>
  `;

  const labelInput = container.querySelector("#timeclock-label");

  container.querySelector("#timeclock-add-past-day")?.addEventListener("click", () => {
    showManualPeriodModal(container, "", false);
  });

  container.querySelector("#timeclock-add-manual")?.addEventListener("click", () => {
    showManualPeriodModal(container, todayISO(), true);
  });

  container.querySelector("#timeclock-add-manual-today")?.addEventListener("click", () => {
    showManualPeriodModal(container, todayISO(), true);
  });

  container.querySelector("#timeclock-punch")?.addEventListener("click", async () => {
    const btn=container.querySelector("#timeclock-punch");
    if(!btn||btn.disabled)return;
    btn.disabled=true;
    try{
      await punch(labelInput?.value,{date:todayISO(),status:today?.status||"idle",updatedAt:today?.updatedAt||null});
      await renderTimeclock(container);
      window.dispatchEvent(new CustomEvent("myhub:data-changed"));
    }catch(err){alert(err.message||"Pointage impossible.");await renderTimeclock(container);}
  });

  container.querySelector("#timeclock-change-label")?.addEventListener("click", async () => {
    const label = String(labelInput?.value || "").trim();
    if (!label) return alert("Donne un nom à ce temps.");
    await changeLabelNow(label);
    await renderTimeclock(container);
    window.dispatchEvent(new CustomEvent("myhub:data-changed"));
  });

  container.querySelector("#timeclock-finish-day")?.addEventListener("click", async () => {
    if (!confirm("Terminer ta journée maintenant ?")) return;
    await finishDay();
    await renderTimeclock(container);
    window.dispatchEvent(new CustomEvent("myhub:data-changed"));
  });

  container.querySelector("#timeclock-edit-today")?.addEventListener("click", () => {
    if (today) showDayEditor(today, container);
  });

  container.querySelectorAll("[data-timeclock-day]").forEach(button => {
    button.addEventListener("click", () => {
      const day = days.find(row => row.id === button.dataset.timeclockDay);
      if (day) showDayEditor(day, container);
    });
  });

  startLiveRefresh(container);
}

export async function getTimeclockSummary() {
  const days = await getDays();
  const week = weekBounds();
  const month = monthBounds();
  const today = days.find(day => day.date === todayISO());

  return {
    todayMs: today ? workMs(today) : 0,
    weekMs: totalBetween(days, week.start, week.end),
    monthMs: totalBetween(days, month.start, month.end),
    status: today?.status || "idle"
  };
}
