import {backupDays,backupAge} from "./backup_policy.js";
import { exportDatabase, validateBackup, importDatabase, getOne, putOne, getDb } from "./db.js";

function bytesToSize(bytes) {
  const n = Number(bytes || 0);
  if (n < 1024) return `${n} o`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} Ko`;
  return `${(n / (1024 * 1024)).toFixed(1)} Mo`;
}

function timestampName(date = new Date()) {
  const pad = value => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth()+1)}-${pad(date.getDate())}_${pad(date.getHours())}${pad(date.getMinutes())}`;
}

export function backupFilename(prefix = "Save My Hub") {
  if (prefix !== "Save My Hub") return `${prefix}_${timestampName()}.json`;
  const date = new Date();
  const pad = v => String(v).padStart(2, "0");
  return `Save My Hub - ${pad(date.getDate())}-${pad(date.getMonth()+1)}-${date.getFullYear()}.json`;
}

export function serializeBackup(payload) {
  return JSON.stringify(payload);
}

export async function sha256(text) {
  if (!globalThis.crypto?.subtle) return "";
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, "0")).join("");
}

export async function prepareBackup() {
  const payload = await exportDatabase();
  const validation = validateBackup(payload);

  if (!validation.valid) {
    throw new Error(validation.errors.join(" ") || "La sauvegarde générée n'est pas valide.");
  }

  const contentRaw = serializeBackup(payload);
  const checksum = await sha256(contentRaw);

  if (checksum) {
    payload.integrity = {
      algorithm: "SHA-256",
      checksum
    };
  }

  const raw = serializeBackup(payload);
  const bytes = new TextEncoder().encode(raw).length;

  return {
    payload,
    raw,
    checksum,
    bytes,
    sizeLabel: bytesToSize(bytes),
    validation
  };
}

export function downloadBackupRaw(raw, filename) {
  const blob = new Blob([raw], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export async function recordBackupSuccess(prepared, type = "manual") {
  const entry = {
    date: prepared.payload.exportedAt || new Date().toISOString(),
    confirmedAt: new Date().toISOString(),
    type,
    totalItems: prepared.validation.stats.totalItems,
    sizeBytes: prepared.bytes,
    checksum: prepared.checksum || "",
    appVersion: prepared.payload.appVersion || "",
    dbVersion: prepared.payload.dbVersion ?? null
  };

  const db=await getDb();
  await new Promise((resolve,reject)=>{
    const tx=db.transaction("settings","readwrite"),store=tx.objectStore("settings"),req=store.get("backup.history");
    req.onsuccess=()=>{const history=Array.isArray(req.result?.value)?req.result.value:[];store.put({key:"backup.history",value:[entry,...history].slice(0,50)});store.put({key:"backup.lastSuccess",value:entry});};
    tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error||Error("Historique non enregistré."));tx.onerror=()=>reject(tx.error);
  });
  if(typeof window!=="undefined")window.dispatchEvent(new CustomEvent("myhub:notification-data-changed"));

  return entry;
}

export async function getBackupStatus() {
  const [last, history, reminderDays] = await Promise.all([
    getOne("settings", "backup.lastSuccess"),
    getOne("settings", "backup.history"),
    getOne("settings", "backup.reminderDays")
  ]);

  const days = backupDays(reminderDays?.value);
  const entry = last?.value || null;
  const ageDays=backupAge(entry?.date);

  return {
    last: entry,
    history: Array.isArray(history?.value) ? history.value : [],
    reminderDays: days,
    ageDays,
    due: ageDays===null || ageDays >= days
  };
}

export async function setBackupReminderDays(days) {
  const value = backupDays(days);
  await putOne("settings", { key: "backup.reminderDays", value });
  return value;
}

export async function readBackupFile(file) {
  if (!file) throw new Error("Aucun fichier sélectionné.");
  const raw = await file.text();

  let payload;
  try {
    payload = JSON.parse(raw);
  } catch {
    throw new Error("Le fichier n'est pas un JSON valide.");
  }

  const validation = validateBackup(payload);
  const expectedChecksum = payload?.integrity?.checksum || "";
  let checksum = "";

  if (expectedChecksum) {
    const content = { ...payload };
    delete content.integrity;
    checksum = await sha256(serializeBackup(content));

    if (!checksum || checksum !== expectedChecksum) {
      validation.valid = false;
      validation.errors.push("Impossible de confirmer l’empreinte SHA-256 du fichier. Le fichier est altéré ou le contrôle indisponible.");
    }
  } else {
    checksum = await sha256(raw);
    validation.warnings.push("Ancienne sauvegarde sans empreinte intégrée : structure vérifiée, mais contrôle SHA-256 interne indisponible.");
  }

  const bytes = new TextEncoder().encode(raw).length;

  return {
    file,
    raw,
    payload,
    validation,
    checksum: expectedChecksum || checksum,
    integrityValid: expectedChecksum ? checksum === expectedChecksum : null,
    bytes,
    sizeLabel: bytesToSize(bytes)
  };
}

export async function createSafetyBackupDownload() {
  const prepared = await prepareBackup();
  downloadBackupRaw(prepared.raw, backupFilename("MyHub_Safety_Before_Restore"));
  // Un téléchargement lancé ne prouve pas que le fichier a été enregistré.
  return prepared;
}

export async function restoreBackup(payload, mode = "replace") {
  return importDatabase(payload, { mode });
}

export function formatBackupDate(value) {
  if (!value) return "Jamais";
  try {
    return new Intl.DateTimeFormat("fr-FR", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit"
    }).format(new Date(value));
  } catch {
    return String(value);
  }
}

export function formatBackupSize(bytes) {
  return bytesToSize(bytes);
}
