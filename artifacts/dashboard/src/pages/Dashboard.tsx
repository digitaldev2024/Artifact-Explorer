import { useState, useMemo, useCallback, useRef } from "react";
import * as XLSX from "xlsx";
import defaultData from "@/data.json";
import { getT, type Lang, type T } from "@/i18n";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, LineChart, Line, ReferenceLine, Legend,
} from "recharts";

// ── Paramètres par défaut ─────────────────────────────────────────────────────
const PORTAIL_MIN_SIM = 35;
const RECHARGE_DEMANDEE = 10;
const JOURS_OUVRABLES_AVRIL = 22;

interface Settings {
  prenom: string; nom: string; centre: string; filter: string;
  gasTarget: number; gasWeight: number; gasLabel: string; gasProrata: boolean;
  pdvTarget: number; pdvWeight: number; pdvLabel: string; pdvProrata: boolean;
  simTarget: number; simWeight: number; simLabel: string; simProrata: boolean;
  plvTarget: number; plvWeight: number; plvLabel: string; plvProrata: boolean;
  joursAbsence: number;
}
const DEFAULT_SETTINGS: Settings = {
  prenom: "Stéphane", nom: "HOUEHOU", centre: "CDS Châlons-sur-Saône", filter: "houehou",
  gasTarget: 850, gasWeight: 40, gasLabel: "GA's", gasProrata: false,
  pdvTarget: 160, pdvWeight: 25, pdvLabel: "PDV actifs", pdvProrata: false,
  simTarget: 50,  simWeight: 25, simLabel: "SIM Pass", simProrata: true,
  plvTarget: 190, plvWeight: 10, plvLabel: "PLV", plvProrata: true,
  joursAbsence: 0,
};
function loadSettings(): Settings {
  try { return { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem("dashboard_settings") ?? "{}") }; }
  catch { return DEFAULT_SETTINGS; }
}

// ── Types ────────────────────────────────────────────────────────────────────
interface GlobalStats {
  totalPDV: number; actifsMars: number; portailActive: number; portailRecharge: number;
  totalGAsDec: number; totalGAsJan: number; totalGAsFev: number; totalGAsMars: number;
  totalGAsPrev: number;
  totalSimPass999: number; totalSim0: number; portailsPlus30Count: number;
  portailsPlus35Count: number; portailProche35Count: number;
  stockFaibleCount: number; stockSim9FaibleCount: number; stockSim14FaibleCount: number; qrCode: number; inactifsAvecPortail: number;
}
interface PDVRow {
  code: string; name: string; town: string; rep: string;
  dec: number; jan: number; fev: number; mars: number; prev: number; total: number;
  portail: number; actif: string;
}
interface PortailRow {
  code: string; name: string; town: string; rep: string;
  portail: number; gasMars: number; actif: string; portailActive: string;
}
interface StockRow {
  code: string; name: string; town: string; rep: string;
  sim0: number; sim9: number; sim14: number; sim19: number; total: number;
}
interface AllPdvRow {
  code: string; name: string; town: string;
  portail: number; gasMars: number; actif: string;
}

interface DashboardData {
  rep: string; label: string;
  _gasCol?: string;
  _allGasCols?: string[];
  globalStats: GlobalStats;
  top50GAs: PDVRow[];
  portailsPlus30: PortailRow[];
  stockFaible: StockRow[];
  stockSim9Faible: StockRow[];
  stockSim14Faible: StockRow[];
  allPdv?: AllPdvRow[];
}

// ── Helpers ──────────────────────────────────────────────────────────────────
function clamp(v: number) { return Math.min(v, 100); }
function pct(v: number, t: number) { return t === 0 ? 0 : Math.round((v / t) * 100); }
function formatEur(n: number) {
  return n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " €";
}
function capName(s: string) { return s.length > 0 ? s.charAt(0).toUpperCase() + s.slice(1).toLowerCase() : s; }

// ── Plan de tournée — constantes et fonctions ─────────────────────────────────
const ROAD_FACTOR = 1.35;   // route réelle vs vol d'oiseau
const AVG_SPEED_KMH = 70;   // vitesse moyenne incluant urbain + interurbain

// Coordonnées approx. des villes connues de la zone commerciale
const TOWN_COORDS: Record<string, { lat: number; lng: number }> = {
  "DIJON":                     { lat: 47.3220, lng: 5.0415 },
  "LONGVIC":                   { lat: 47.2942, lng: 5.0603 },
  "CHENÔVE":                   { lat: 47.2833, lng: 5.0167 },
  "MARSANNAY-LA-COTE":         { lat: 47.2542, lng: 5.0358 },
  "MACON":                     { lat: 46.3071, lng: 4.8303 },
  "BOURG EN BRESSE":           { lat: 46.2050, lng: 5.2267 },
  "SAINT-LAURENT-SUR-SAONE":  { lat: 46.3167, lng: 4.8333 },
  "MESSEY-SUR-GROSNE":         { lat: 46.7167, lng: 4.7000 },
  "SAINT DENIS LÈS BOURG":     { lat: 46.2167, lng: 5.2333 },
  "CHALON SUR SAONE":          { lat: 46.7806, lng: 4.8524 },
  "CHALON-SUR-SAÔNE":          { lat: 46.7806, lng: 4.8524 },
  "LE CREUSOT":                { lat: 46.8083, lng: 4.4333 },
  "AUTUN":                     { lat: 46.9483, lng: 4.2983 },
  "MONTCEAU-LES-MINES":        { lat: 46.6667, lng: 4.3667 },
  "AUXERRE":                   { lat: 47.7981, lng: 3.5673 },
  "SENS":                      { lat: 48.1972, lng: 3.2856 },
  "MIGENNES":                  { lat: 47.9667, lng: 3.5167 },
  "AVALLON":                   { lat: 47.4878, lng: 3.9072 },
  "BLENEAU":                   { lat: 47.6000, lng: 2.9333 },
  "VILLENEUVE-SUR-YONNE":      { lat: 48.0833, lng: 3.3000 },
  "SAINT-PERE":                { lat: 47.4583, lng: 3.9333 },
  "NEVERS":                    { lat: 46.9900, lng: 3.1600 },
  "PREMERY":                   { lat: 47.1833, lng: 3.3333 },
  "COSNE COURS SUR LOIRE":     { lat: 47.4072, lng: 2.9264 },
  "CERCY-LA-TOUR":             { lat: 46.8667, lng: 3.6500 },
  "SAINT PIERRE LE MOUTIER":   { lat: 46.7833, lng: 3.1167 },
  "CORBIGNY":                  { lat: 47.2583, lng: 3.6833 },
  "TOURNUS":                   { lat: 46.5667, lng: 4.9000 },
  "LOUHANS":                   { lat: 46.6267, lng: 5.2247 },
  "PARAY-LE-MONIAL":           { lat: 46.4500, lng: 4.1167 },
  "BEAUNE":                    { lat: 47.0236, lng: 4.8403 },
  "NUITS-SAINT-GEORGES":       { lat: 47.1167, lng: 4.9500 },
  "SEMUR-EN-AUXOIS":           { lat: 47.4833, lng: 4.3333 },
  "JOIGNY":                    { lat: 47.9833, lng: 3.3833 },
  "TONNERRE":                  { lat: 47.8569, lng: 3.9794 },
};

/** Distance à vol d'oiseau en km (formule de Haversine) */
function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371;
  const dLat = (b.lat - a.lat) * Math.PI / 180;
  const dLng = (b.lng - a.lng) * Math.PI / 180;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * Math.PI / 180) * Math.cos(b.lat * Math.PI / 180) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(s), Math.sqrt(1 - s));
}

/** Distance estimée sur route (km) et durée (min) */
function roadEstimate(km: number): { roadKm: number; minutes: number } {
  const roadKm = Math.round(km * ROAD_FACTOR * 10) / 10;
  const minutes = Math.round((roadKm / AVG_SPEED_KMH) * 60);
  return { roadKm, minutes };
}

/** Algorithme du plus proche voisin */
function nearestNeighbor<T extends { lat: number; lng: number }>(
  start: { lat: number; lng: number },
  stops: T[],
): T[] {
  const remaining = [...stops];
  const route: T[] = [];
  let current = start;
  while (remaining.length > 0) {
    let minDist = Infinity, minIdx = 0;
    for (let i = 0; i < remaining.length; i++) {
      const d = haversineKm(current, remaining[i]);
      if (d < minDist) { minDist = d; minIdx = i; }
    }
    route.push(remaining[minIdx]);
    current = remaining[minIdx];
    remaining.splice(minIdx, 1);
  }
  return route;
}

/** Géocodage via Nominatim (OpenStreetMap) — 1 requête par appel, respecte le rate limit */
async function geocodeNominatim(query: string): Promise<{ lat: number; lng: number } | null> {
  try {
    const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(query + ", France")}&format=json&limit=1&countrycodes=fr&accept-language=fr`;
    const res = await fetch(url, { headers: { "User-Agent": "DashboardCommercial/1.0" } });
    const data = await res.json();
    if (Array.isArray(data) && data.length > 0) {
      return { lat: parseFloat(data[0].lat), lng: parseFloat(data[0].lon) };
    }
  } catch { /* ignore */ }
  return null;
}

/**
 * Applique un micro-décalage déterministe aux PDV d'une même ville
 * pour que le nearest-neighbor et les distances intra-ville soient significatifs.
 * Rayon de ~300 m à ~900 m autour du centroïde de la ville.
 */
function intraCityOffset(
  base: { lat: number; lng: number },
  code: string,
  indexInTown: number,
): { lat: number; lng: number } {
  // Hash déterministe basé sur le code PDV
  let h = 0;
  for (let i = 0; i < code.length; i++) h = (h * 31 + code.charCodeAt(i)) >>> 0;
  // Angle unique par PDV, rayon entre 300 m et 900 m
  const angle = ((h % 360) + indexInTown * 47) * (Math.PI / 180);
  const radiusDeg = (0.003 + (h % 7) * 0.001); // ~330m–1050m en latitude
  return {
    lat: base.lat + radiusDeg * Math.cos(angle),
    lng: base.lng + radiusDeg * Math.sin(angle) / Math.cos(base.lat * Math.PI / 180),
  };
}

/** Pause pour respecter le rate limit Nominatim (1 req/s) */
function sleep(ms: number) { return new Promise(r => setTimeout(r, ms)); }

function parseExcelData(rawRows: any[], settings: Settings): DashboardData {
  const filterKey = settings.filter.trim().toLowerCase() || "houehou";
  const repLabel = `${settings.prenom} ${settings.nom} — ${settings.centre}`;
  const stef = rawRows.filter((r: any) =>
    (r.current_region_sales_representatives || "").toLowerCase().includes(filterKey)
  );
  if (stef.length === 0) throw new Error(`Aucun PDV trouvé pour ${repLabel} dans ce fichier. Vérifiez le filtre « ${settings.filter} ».`);

  const sum = (col: string) => stef.reduce((s: number, r: any) => s + Number(r[col] || 0), 0);
  const count = (pred: (r: any) => boolean) => stef.filter(pred).length;

  // Simple, robust column finder — plain toLowerCase, no apostrophe normalisation.
  const allCols = Object.keys(stef[0] as object);
  const findCol = (...keywords: string[]): string | null =>
    allCols.find(c => {
      const low = c.toLowerCase();
      return keywords.every(k => low.includes(k.toLowerCase()));
    }) ?? null;

  // Prefer Avril columns over Mars columns
  const gasAvrilCol = findCol("ga", "avril");
  const gasMarsCol  = findCol("ga", "mars") ?? "Ga's Mars";
  const hasAvril    = gasAvrilCol !== null;   // column exists = it's an Avril file
  const gasCol      = hasAvril ? gasAvrilCol! : gasMarsCol;

  const actifCol    = (hasAvril ? findCol("actif", "avril") : null) ?? findCol("actif", "mars") ?? "Actif / Inactif Mars";
  const qrCol       = (hasAvril ? findCol("qr", "avril") : null) ?? findCol("qr", "mars") ?? "Transaction QR code Mars";

  const monthLabel  = hasAvril ? "Avril 2026" : "Mars 2026";
  const allGasCols  = allCols.filter(c => c.toLowerCase().includes("ga"));
  console.log("[parseExcelData]", { gasCol, actifCol, qrCol, monthLabel, allGasCols, allCols: allCols.slice(0, 20) });

  const gasFevCol = "Ga's Février";
  const gasJanCol = "Ga's Janvier";
  const gasDecCol = "GA's décembre 2025";

  // Dynamic SIM stock column detection — must be before globalStats
  const sim0Col  = findCol("stock", "sim", "0")   ?? "Stock Théorique SIM 0€";
  const sim9Col  = findCol("stock", "sim", "9")   ?? "Stock Théorique SIM PASS 9,99€";
  const sim14Col = findCol("stock", "sim", "14")  ?? "Stock SIM PASS 14,99€";
  const sim19Col = findCol("stock", "sim", "19")  ?? "Stock Théorique SIM PASS 19,99€";
  const sim24Col = findCol("stock", "sim", "24")  ?? null;
  const getStock = (r: any, col: string | null) => col ? Number(r[col] || 0) : 0;
  const totalStock = (r: any) => getStock(r, sim0Col) + getStock(r, sim9Col) + getStock(r, sim14Col) + getStock(r, sim19Col) + getStock(r, sim24Col);

  const prevCol = hasAvril ? gasMarsCol : gasFevCol;

  const globalStats: GlobalStats = {
    totalPDV: stef.length,
    actifsMars: count(r => r[actifCol] === "Actif"),
    portailActive: count(r => r["Portail activé Oui/Non"] === "Oui"),
    portailRecharge: count(r => r["Portail Rechargé Oui/Non"] === "Oui"),
    totalGAsDec: sum(gasDecCol),
    totalGAsJan: sum(gasJanCol),
    totalGAsFev: sum(gasFevCol),
    totalGAsMars: sum(gasCol),
    totalGAsPrev: sum(prevCol),
    totalSimPass999: sum(sim9Col),
    totalSim0: sum(sim0Col),
    portailsPlus30Count: count(r => Number(r["Dispo portail €"]) > 30),
    portailsPlus35Count: count(r => Number(r["Dispo portail €"]) >= PORTAIL_MIN_SIM),
    portailProche35Count: count(r => Number(r["Dispo portail €"]) >= PORTAIL_MIN_SIM - RECHARGE_DEMANDEE && Number(r["Dispo portail €"]) < PORTAIL_MIN_SIM),
    stockFaibleCount: count(r => { const tot = totalStock(r); return tot > 0 && tot < 5; }),
    stockSim9FaibleCount: count(r => { const v = getStock(r, sim9Col); return v > 0 && v < 5; }),
    stockSim14FaibleCount: count(r => { const v = getStock(r, sim14Col); return v > 0 && v < 5; }),
    qrCode: count(r => r[qrCol] === "Oui"),
    inactifsAvecPortail: count(r => Number(r[gasCol]) === 0 && r["Portail activé Oui/Non"] === "Oui"),
  };

  const top50GAs = stef
    .filter((r: any) => Number(r[gasCol]) > 0)
    .sort((a: any, b: any) => Number(b[gasCol]) - Number(a[gasCol]))
    .slice(0, 50)
    .map((r: any) => ({
      code: r.current_shop_code, name: r.current_shop_name, town: r.current_shop_town,
      rep: r.current_region_sales_representatives,
      dec: Number(r[gasDecCol] || 0), jan: Number(r[gasJanCol] || 0),
      fev: Number(r[gasFevCol] || 0), mars: Number(r[gasCol] || 0),
      prev: Number(r[prevCol] || 0),
      total: Number(r["Total GA's M-4"] || 0), portail: Number(r["Dispo portail €"] || 0),
      actif: r[actifCol] || "",
    }));

  const portailsPlus30 = stef
    .filter((r: any) => Number(r["Dispo portail €"]) > 30)
    .sort((a: any, b: any) => Number(b["Dispo portail €"]) - Number(a["Dispo portail €"]))
    .map((r: any) => ({
      code: r.current_shop_code, name: r.current_shop_name, town: r.current_shop_town,
      rep: r.current_region_sales_representatives,
      portail: Number(r["Dispo portail €"]), gasMars: Number(r[gasCol] || 0),
      actif: r[actifCol] || "", portailActive: r["Portail activé Oui/Non"] || "",
    }));

  const mapStockRow = (r: any) => {
    const sim0 = getStock(r, sim0Col); const sim9 = getStock(r, sim9Col);
    const sim14 = getStock(r, sim14Col); const sim19 = getStock(r, sim19Col);
    const sim24 = getStock(r, sim24Col);
    return {
      code: r.current_shop_code, name: r.current_shop_name, town: r.current_shop_town,
      rep: r.current_region_sales_representatives,
      sim0, sim9, sim14, sim19, sim24,
      total: sim0 + sim9 + sim14 + sim19 + sim24,
    };
  };

  const stockFaible = stef
    .filter((r: any) => { const t = totalStock(r); return t > 0 && t < 5; })
    .map(mapStockRow)
    .sort((a: any, b: any) => a.total - b.total);

  const stockSim9Faible = stef
    .filter((r: any) => { const v = getStock(r, sim9Col); return v > 0 && v < 5; })
    .map(mapStockRow)
    .sort((a: any, b: any) => a.sim9 - b.sim9);

  const stockSim14Faible = stef
    .filter((r: any) => { const v = getStock(r, sim14Col); return v > 0 && v < 5; })
    .map(mapStockRow)
    .sort((a: any, b: any) => a.sim14 - b.sim14);

  // All PDV (complete list for tour planning city view)
  const allPdv: AllPdvRow[] = stef.map((r: any) => ({
    code: r.current_shop_code,
    name: r.current_shop_name,
    town: (r.current_shop_town ?? "").toLowerCase(),
    portail: Number(r["Dispo portail €"] || 0),
    gasMars: Number(r[gasCol] || 0),
    actif: r[actifCol] || "",
  }));

  return { rep: repLabel, label: monthLabel, _gasCol: gasCol, _allGasCols: allGasCols, globalStats, top50GAs, portailsPlus30, stockFaible, stockSim9Faible, stockSim14Faible, allPdv };
}

// ── Load from localStorage or default ────────────────────────────────────────
function loadStoredData(): DashboardData | null {
  try {
    const raw = localStorage.getItem("dashboard_imported_data");
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}

// ── Small UI components ───────────────────────────────────────────────────────
function Badge({ children, color }: { children: React.ReactNode; color: string }) {
  return <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold ${color}`}>{children}</span>;
}
function ProgressBar({ value, max, color }: { value: number; max: number; color: string }) {
  return (
    <div className="bg-gray-100 rounded-full h-2.5 w-full">
      <div className="h-2.5 rounded-full transition-all" style={{ width: `${clamp(pct(value, max))}%`, backgroundColor: color }} />
    </div>
  );
}
const WazeIcon = () => (
  <svg viewBox="0 0 32 32" className="w-4 h-4 fill-white flex-shrink-0" xmlns="http://www.w3.org/2000/svg">
    <path d="M16 2C8.268 2 2 8.268 2 16c0 4.14 1.664 7.89 4.36 10.626L5.2 29.8a1 1 0 0 0 1.2 1.2l3.174-1.16A13.908 13.908 0 0 0 16 30c7.732 0 14-6.268 14-14S23.732 2 16 2zm0 26c-2.2 0-4.27-.62-6.02-1.7l-.43-.27-2.47.9.9-2.47-.27-.43A11.94 11.94 0 0 1 4 16C4 9.373 9.373 4 16 4s12 5.373 12 12-5.373 12-12 12z"/>
    <circle cx="12" cy="14" r="1.5"/><circle cx="20" cy="14" r="1.5"/>
    <path d="M11.5 18.5c1 1.5 2.5 2 4.5 2s3.5-.5 4.5-2" stroke="white" strokeWidth="1.5" fill="none" strokeLinecap="round"/>
  </svg>
);

function TourneeTable({ stops, showZone, t }: {
  stops: { code: string; name: string; town: string; portail: number; gasMars: number; actif: string; priority: 1|2|3|4; priorityLabel: string; priorityColor: string; objectifVisite: string; wazeUrl: string; zone: string }[];
  showZone: boolean;
  t: T;
}) {
  if (stops.length === 0) return <div className="p-8 text-center text-gray-400 text-sm">{t.tournee_empty_zone}</div>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="bg-gray-50 border-b border-gray-100">
            <th className="px-4 py-3 text-left font-semibold text-gray-600 w-8">#</th>
            <th className="px-4 py-3 text-left font-semibold text-gray-600">{t.col_pdv}</th>
            {showZone && <th className="px-4 py-3 text-left font-semibold text-gray-600">{t.col_ville}</th>}
            <th className="px-4 py-3 text-left font-semibold text-gray-600">{t.col_priority}</th>
            <th className="px-4 py-3 text-left font-semibold text-gray-600">{t.col_objectif_visite}</th>
            <th className="px-4 py-3 text-right font-semibold text-gray-600">{t.col_dispo}</th>
            <th className="px-4 py-3 text-right font-semibold text-gray-600">{t.col_gas_mars}</th>
            <th className="px-4 py-3 text-center font-semibold text-gray-600">Waze</th>
          </tr>
        </thead>
        <tbody>
          {stops.map((stop, i) => (
            <tr key={stop.code} className={`border-b border-gray-50 hover:bg-blue-50 transition-colors ${i%2===0?"bg-white":"bg-gray-50/40"}`}>
              <td className="px-4 py-2.5 text-gray-400 font-mono text-xs">{i+1}</td>
              <td className="px-4 py-2.5">
                <div className="font-semibold text-gray-900">{stop.name.toLowerCase().replace(/\b\w/g, c => c.toUpperCase())}</div>
                <div className="text-xs text-gray-400">{stop.code}</div>
              </td>
              {showZone && <td className="px-4 py-2.5 text-gray-600 font-medium">{stop.town.charAt(0)+stop.town.slice(1).toLowerCase()}</td>}
              <td className="px-4 py-2.5">
                <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold ${stop.priorityColor}`}>{stop.priorityLabel}</span>
              </td>
              <td className="px-4 py-2.5 text-gray-600 text-xs max-w-xs">{stop.objectifVisite}</td>
              <td className="px-4 py-2.5 text-right">
                <span className={`font-bold text-sm ${stop.portail >= 35 ? "text-green-600" : stop.portail >= 25 ? "text-orange-500" : "text-gray-500"}`}>
                  {stop.portail > 0 ? stop.portail.toLocaleString("fr-FR", { minimumFractionDigits: 2 }) + " €" : "—"}
                </span>
              </td>
              <td className="px-4 py-2.5 text-right">
                <span className={`font-bold ${stop.gasMars >= 20?"text-green-600":stop.gasMars>=10?"text-blue-600":stop.gasMars>0?"text-gray-700":"text-red-400"}`}>{stop.gasMars}</span>
              </td>
              <td className="px-4 py-2.5 text-center">
                <a href={stop.wazeUrl} target="_blank" rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 bg-[#33CCFF] hover:bg-[#00AADD] text-white text-xs font-bold px-3 py-1.5 rounded-lg transition-colors shadow-sm">
                  <WazeIcon />Waze
                </a>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function StockTable({ rows, highlightCol, borderColor, headBg, headText, t }: {
  rows: { code: string; name: string; town: string; sim0: number; sim9: number; sim14: number; sim19: number; total: number }[];
  highlightCol: "sim9" | "sim14" | null;
  borderColor: string; headBg: string; headText: string;
  t: T;
}) {
  if (rows.length === 0) return <div className="bg-white rounded-xl border border-gray-100 p-6 text-center text-gray-400 text-sm">{t.stock_empty}</div>;
  const rightCols = ["SIM 0€","SIM 9,99€","SIM 14,99€","SIM 19,99€"];
  const headers = [t.col_pdv, t.col_ville, "SIM 0€", "SIM 9,99€", "SIM 14,99€", "SIM 19,99€", t.col_total];
  return (
    <div className={`bg-white rounded-xl border ${borderColor} shadow-sm overflow-hidden`}>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className={`${headBg} border-b ${borderColor}`}>
              {headers.map(h => (
                <th key={h} className={`px-4 py-3 font-semibold ${headText} ${rightCols.includes(h) || h === t.col_total ? "text-right" : "text-left"}`}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.code} className={`border-b border-gray-50 hover:bg-blue-50 transition-colors ${i%2===0?"bg-white":"bg-gray-50/40"}`}>
                <td className="px-4 py-2.5">
                  <div className="font-medium text-gray-900 capitalize">{r.name.toLowerCase()}</div>
                  <div className="text-xs text-gray-400">{r.code}</div>
                </td>
                <td className="px-4 py-2.5 text-gray-600">{r.town.charAt(0).toUpperCase() + r.town.slice(1).toLowerCase()}</td>
                {[
                  { key: "sim0", v: r.sim0 }, { key: "sim9", v: r.sim9 },
                  { key: "sim14", v: r.sim14 }, { key: "sim19", v: r.sim19 },
                ].map(({ key, v }) => (
                  <td key={key} className="px-4 py-2.5 text-right">
                    <span className={`font-medium ${highlightCol === key ? (v <= 1 ? "text-red-600 font-bold" : v <= 3 ? "text-orange-500 font-bold" : "text-yellow-600 font-bold") : v > 0 ? "text-gray-700" : "text-gray-300"}`}>{v}</span>
                    {highlightCol === key && v < 5 && v > 0 && <span className="ml-1 text-xs text-red-500">⚠</span>}
                  </td>
                ))}
                <td className="px-4 py-2.5 text-right">
                  <Badge color={r.total <= 1 ? "bg-red-200 text-red-800" : r.total <= 3 ? "bg-orange-100 text-orange-700" : "bg-yellow-100 text-yellow-700"}>{r.total}</Badge>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function KpiCard({ label, value, sub, icon, alert }: { label: string; value: string | number; sub?: string; icon: string; alert?: boolean }) {
  return (
    <div className={`bg-white rounded-xl border shadow-sm p-4 flex flex-col gap-2 ${alert ? "border-red-300 bg-red-50" : "border-gray-100"}`}>
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-gray-500 uppercase tracking-wide">{label}</span>
        <span className="text-xl">{icon}</span>
      </div>
      <div className={`text-2xl font-bold ${alert ? "text-red-600" : "text-gray-900"}`}>{value}</div>
      {sub && <div className="text-xs text-gray-400">{sub}</div>}
    </div>
  );
}

// ── Main component ─────────────────────────────────────────────────────────────
type Tab = "apercu" | "objectifs" | "plan" | "tournee" | "plan-tournee" | "portails" | "top50" | "stock" | "import";

interface RouteStop {
  code: string; name: string; town: string;
  portail: number; gasMars: number; actif: string;
  priority: 1 | 2 | 3 | 4;
  priorityLabel: string; priorityColor: string;
  wazeUrl: string; zone: string;
  lat: number; lng: number;
  distFromPrev: number | null;   // distance from previous stop (or start) → this stop
  timeFromPrev: number | null;   // travel time from previous stop (or start) → this stop
  distToEnd: number | null;      // only set on last stop: distance last stop → endpoint
  timeToEnd: number | null;
}

export default function Dashboard() {
  const [tab, setTab] = useState<Tab>("apercu");
  const [lang, setLang] = useState<Lang>(() => (localStorage.getItem("dashboard_lang") as Lang) ?? "fr");
  const toggleLang = () => setLang(l => { const n = l === "fr" ? "en" : "fr"; localStorage.setItem("dashboard_lang", n); return n; });
  const t = useMemo(() => getT(lang), [lang]);
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [showSettings, setShowSettings] = useState(false);
  const [settingsPanel, setSettingsPanel] = useState<"commercial" | "objectifs">("commercial");
  const [editSettings, setEditSettings] = useState<Settings>(loadSettings);
  const [importedData, setImportedData] = useState<DashboardData | null>(() => loadStoredData());
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [importPreview, setImportPreview] = useState<DashboardData | null>(null);
  const [rawRows, setRawRows] = useState<any[] | null>(null);
  const [availableReps, setAvailableReps] = useState<string[]>([]);
  const [importSuccess, setImportSuccess] = useState<string | null>(null);
  // PLV déployés en avril — saisi manuellement (non présent dans le fichier Excel)
  const [gasRealise, setGasRealise] = useState<number>(() => {
    try { return Number(localStorage.getItem("dashboard_gas_realise") ?? "0"); } catch { return 0; }
  });
  const [pdvActifsRealise, setPdvActifsRealise] = useState<number>(() => {
    try { return Number(localStorage.getItem("dashboard_pdv_realise") ?? "0"); } catch { return 0; }
  });
  const [simRealise, setSimRealise] = useState<number>(() => {
    try { return Number(localStorage.getItem("dashboard_sim_realise") ?? "0"); } catch { return 0; }
  });
  const [plvRealise, setPlvRealise] = useState<number>(() => {
    try { return Number(localStorage.getItem("dashboard_plv_realise") ?? "0"); } catch { return 0; }
  });
  const [showRealisesInput, setShowRealisesInput] = useState(false);
  const [realisesDraft, setRealisesDraft] = useState({ gas: "0", pdv: "0", sim: "0", plv: "0" });
  const [portailSearch, setPortailSearch] = useState("");
  const [top50Search, setTop50Search] = useState("");
  const [tourneeDay, setTourneeDay] = useState(0);
  const [planSem, setPlanSem] = useState(0);
  const [checked, setChecked] = useState<Record<string, boolean>>(() => {
    try { return JSON.parse(localStorage.getItem("plan_checklist") ?? "{}"); } catch { return {}; }
  });
  const toggleCheck = (key: string) => {
    setChecked(prev => {
      const next = { ...prev, [key]: !prev[key] };
      localStorage.setItem("plan_checklist", JSON.stringify(next));
      return next;
    });
  };
  const [tourneeSearch, setTourneeSearch] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  // ── Plan de tournée state ──────────────────────────────────────────────────
  const [tourStart, setTourStart] = useState("Chalon-sur-Saône");
  const [tourEnd, setTourEnd] = useState("Chalon-sur-Saône");
  const [tourSelected, setTourSelected] = useState<Set<string>>(new Set());
  const [tourRoute, setTourRoute] = useState<RouteStop[] | null>(null);
  const [tourGeocoding, setTourGeocoding] = useState(false);
  const [tourError, setTourError] = useState<string | null>(null);
  const [tourSearch, setTourSearch] = useState("");
  const [tourActiveCities, setTourActiveCities] = useState<Set<string>>(new Set()); // lowercase town keys
  const [tourCityInput, setTourCityInput] = useState("");
  const [tourGeolocating, setTourGeolocating] = useState(false);
  const [tourGpsCoords, setTourGpsCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [tourCoordsMap, setTourCoordsMap] = useState<Map<string, { lat: number; lng: number }>>(new Map());
  const tourCoordsFileRef = useRef<HTMLInputElement>(null);
  const [tourCoordsLabel, setTourCoordsLabel] = useState<string | null>(null);

  // Proratisation
  const joursAbsence = settings.joursAbsence ?? 0;
  const joursTravailles = Math.max(1, JOURS_OUVRABLES_AVRIL - joursAbsence);
  const prorata = (base: number, active: boolean) => active ? Math.round(base * joursTravailles / JOURS_OUVRABLES_AVRIL) : base;

  // Objectifs dérivés des settings (modifiables) — proratisés si activé
  const OBJ = {
    gas: { target: prorata(settings.gasTarget, settings.gasProrata ?? false), targetFull: settings.gasTarget, weight: settings.gasWeight, label: settings.gasLabel || "GA's",          icon: "📶", color: "#3b82f6", prorata: settings.gasProrata ?? false },
    pdv: { target: prorata(settings.pdvTarget, settings.pdvProrata ?? false), targetFull: settings.pdvTarget, weight: settings.pdvWeight, label: settings.pdvLabel || t.obj_pdv_label, icon: "🏪", color: "#10b981", prorata: settings.pdvProrata ?? false },
    sim: { target: prorata(settings.simTarget, settings.simProrata ?? true),  targetFull: settings.simTarget, weight: settings.simWeight, label: settings.simLabel || t.obj_sim_label, icon: "📦", color: "#8b5cf6", prorata: settings.simProrata ?? true },
    plv: { target: prorata(settings.plvTarget, settings.plvProrata ?? true),  targetFull: settings.plvTarget, weight: settings.plvWeight, label: settings.plvLabel || t.obj_plv_label, icon: "🧩", color: "#f59e0b", prorata: settings.plvProrata ?? true },
  };

  // Active data: imported > default (March)
  const refData = (importedData ?? defaultData) as unknown as DashboardData;
  // Dynamic month label derived from imported file (Avril or Mars)
  const monthShort = refData.label?.toLowerCase().includes("avril") ? (lang === "fr" ? "Avril" : "April") : (lang === "fr" ? "Mars" : "March");
  const monthUpper = monthShort.toUpperCase();

  // April realized — all entered manually and persisted in localStorage
  const avrilRealise = {
    gas: gasRealise,
    pdv: pdvActifsRealise,
    sim: simRealise,
    plv: plvRealise,
  };

  // Save all réalisés to state + localStorage
  const saveRealises = (gas: number, pdv: number, sim: number, plv: number) => {
    const g = Math.max(0, gas), p = Math.max(0, pdv), s = Math.max(0, sim), pl = Math.max(0, plv);
    setGasRealise(g); localStorage.setItem("dashboard_gas_realise", String(g));
    setPdvActifsRealise(p); localStorage.setItem("dashboard_pdv_realise", String(p));
    setSimRealise(s); localStorage.setItem("dashboard_sim_realise", String(s));
    setPlvRealise(pl); localStorage.setItem("dashboard_plv_realise", String(pl));
  };
  const savePlv = (v: number) => saveRealises(gasRealise, pdvActifsRealise, simRealise, v);

  // Save a single réalisé field (keeps the other three intact)
  const saveOneRealise = useCallback((key: "gas" | "pdv" | "sim" | "plv", raw: string) => {
    const v = Math.max(0, parseInt(raw, 10) || 0);
    setRealisesDraft(d => ({ ...d, [key]: String(v) }));
    const vals = { gas: gasRealise, pdv: pdvActifsRealise, sim: simRealise, plv: plvRealise };
    vals[key] = v;
    const { gas: g, pdv: p, sim: s, plv: pl } = vals;
    setGasRealise(g); localStorage.setItem("dashboard_gas_realise", String(g));
    setPdvActifsRealise(p); localStorage.setItem("dashboard_pdv_realise", String(p));
    setSimRealise(s); localStorage.setItem("dashboard_sim_realise", String(s));
    setPlvRealise(pl); localStorage.setItem("dashboard_plv_realise", String(pl));
  }, [gasRealise, pdvActifsRealise, simRealise, plvRealise]);

  // Weighted score based on April realized
  const scoreGas = clamp(pct(avrilRealise.gas, OBJ.gas.target)) * OBJ.gas.weight / 100;
  const scorePdv = clamp(pct(avrilRealise.pdv, OBJ.pdv.target)) * OBJ.pdv.weight / 100;
  const scoreSim = clamp(pct(avrilRealise.sim, OBJ.sim.target)) * OBJ.sim.weight / 100;
  const scorePlv = clamp(pct(avrilRealise.plv, OBJ.plv.target)) * OBJ.plv.weight / 100;
  const scoreTotal = Math.round(scoreGas + scorePdv + scoreSim + scorePlv);
  const scoreBg = scoreTotal >= 80 ? "from-green-600 to-green-700" : scoreTotal >= 60 ? "from-blue-600 to-blue-700" : scoreTotal >= 40 ? "from-orange-500 to-orange-600" : "from-slate-700 to-slate-800";
  const scoreColor = scoreTotal >= 80 ? "text-green-600" : scoreTotal >= 60 ? "text-blue-600" : scoreTotal >= 40 ? "text-orange-500" : "text-slate-700";

  // Plan calculations based on March data (potential assets for April)
  const g = refData.globalStats;
  const portailEligibles35 = g.portailsPlus35Count;
  const portailProche35 = g.portailProche35Count;

  // Daily targets for April (use joursTravailles for proratised KPIs)
  const gasParJour = Math.ceil(OBJ.gas.target / joursTravailles);
  const pdvParSemaine = Math.ceil(OBJ.pdv.target / Math.ceil(joursTravailles / 5));
  const simParSemaine = Math.ceil(OBJ.sim.target / Math.ceil(joursTravailles / 5));

  // ── Plan d'action — données semainier ────────────────────────────────────
  const planSemaines = [
    { label: t.plan_s1_label, jours: 5 },
    { label: t.plan_s2_label, jours: 5 },
    { label: t.plan_s3_label, jours: 4 },
    { label: t.plan_s4_label, jours: 7 },
  ];
  const totalPlanJours = planSemaines.reduce((s, w) => s + w.jours, 0);
  const planCibles = planSemaines.reduce<{ gas: number; pdv: number; sim: number; plv: number }[]>((acc, s) => {
    const prev = acc[acc.length - 1] ?? { gas: 0, pdv: 0, sim: 0, plv: 0 };
    acc.push({
      gas: Math.round(prev.gas + OBJ.gas.target * s.jours / totalPlanJours),
      pdv: Math.round(prev.pdv + OBJ.pdv.target * s.jours / totalPlanJours),
      sim: Math.round(prev.sim + OBJ.sim.target * s.jours / totalPlanJours),
      plv: Math.round(prev.plv + OBJ.plv.target * s.jours / totalPlanJours),
    });
    return acc;
  }, []);
  const planChecklist: { key: string; label: string; icon: string }[][] = [
    [
      { key: "s1_stock",      icon: "📦", label: t.checklist_s1_stock(g.stockFaibleCount) },
      { key: "s1_sim_elig",   icon: "📶", label: t.checklist_s1_sim_elig(portailEligibles35, PORTAIL_MIN_SIM) },
      { key: "s1_top10",      icon: "🏆", label: t.checklist_s1_top10 },
      { key: "s1_recharge",   icon: "⚡", label: t.checklist_s1_recharge(RECHARGE_DEMANDEE, portailProche35, PORTAIL_MIN_SIM) },
      { key: "s1_inactifs",   icon: "🔄", label: t.checklist_s1_inactifs(g.inactifsAvecPortail) },
      { key: "s1_plv",        icon: "🧩", label: t.checklist_s1_plv },
      { key: "s1_bilan",      icon: "📋", label: t.checklist_s1_bilan },
    ],
    [
      { key: "s2_suivi_sim",  icon: "📦", label: t.checklist_s2_suivi_sim },
      { key: "s2_top50",      icon: "🏆", label: t.checklist_s2_top50 },
      { key: "s2_recharge",   icon: "⚡", label: t.checklist_s2_recharge },
      { key: "s2_nouveaux",   icon: "🆕", label: t.checklist_s2_nouveaux },
      { key: "s2_plv_zone",   icon: "🧩", label: t.checklist_s2_plv_zone },
      { key: "s2_ga_rythme",  icon: "📶", label: t.checklist_s2_ga_rythme(gasParJour) },
      { key: "s2_bilan",      icon: "📋", label: t.checklist_s2_bilan(planCibles[1]?.gas ?? 0, planCibles[1]?.pdv ?? 0) },
    ],
    [
      { key: "s3_pdv_inter",   icon: "🏪", label: t.checklist_s3_pdv_inter },
      { key: "s3_sim_relance", icon: "📦", label: t.checklist_s3_sim_relance },
      { key: "s3_plv",         icon: "🧩", label: t.checklist_s3_plv(planCibles[2]?.plv ?? 127, OBJ.plv.target) },
      { key: "s3_zones",       icon: "🌊", label: t.checklist_s3_zones },
      { key: "s3_actifs",      icon: "✅", label: t.checklist_s3_actifs(planCibles[2]?.pdv ?? 0) },
      { key: "s3_bilan",       icon: "📋", label: t.checklist_s3_bilan(planCibles[2]?.gas ?? 0, planCibles[2]?.sim ?? 0) },
    ],
    [
      { key: "s4_sprint_gas", icon: "🚀", label: t.checklist_s4_sprint_gas(gasParJour) },
      { key: "s4_sim_final",  icon: "📦", label: t.checklist_s4_sim_final },
      { key: "s4_pdv_160",    icon: "🏪", label: t.checklist_s4_pdv_160 },
      { key: "s4_plv_close",  icon: "🧩", label: t.checklist_s4_plv_close },
      { key: "s4_zone_macon", icon: "🌾", label: t.checklist_s4_zone_macon },
      { key: "s4_verif_data", icon: "📊", label: t.checklist_s4_verif_data },
      { key: "s4_bilan",      icon: "🎯", label: t.checklist_s4_bilan },
    ],
  ];

  const isAvril = refData.label?.toLowerCase().includes("avril");
  const prevMonthLabel = isAvril ? t.month_mars : t.month_feb;
  const currMonthLabel = isAvril ? (lang === "fr" ? "Avril" : "April") : t.month_mars;
  const gPrev = g.totalGAsPrev ?? (isAvril ? g.totalGAsFev : g.totalGAsFev);

  // Evolution chart — when file is April: Déc, Jan, Fév, Mars(prev), Avril(current), Objectif
  const evolutionGAs = isAvril
    ? [
        { mois: t.month_dec,          gas: g.totalGAsDec,  type: "historique" },
        { mois: t.month_jan,          gas: g.totalGAsJan,  type: "historique" },
        { mois: t.month_feb,          gas: g.totalGAsFev,  type: "historique" },
        { mois: t.month_mars,         gas: gPrev,          type: "historique" },
        { mois: currMonthLabel,        gas: g.totalGAsMars, type: "historique" },
        { mois: t.chart_avr_objectif, gas: OBJ.gas.target, type: "objectif" },
      ]
    : [
        { mois: t.month_dec,          gas: g.totalGAsDec,  type: "historique" },
        { mois: t.month_jan,          gas: g.totalGAsJan,  type: "historique" },
        { mois: t.month_feb,          gas: g.totalGAsFev,  type: "historique" },
        { mois: t.month_mars,         gas: g.totalGAsMars, type: "historique" },
        { mois: t.chart_avr_realise,  gas: avrilRealise.gas, type: "realise" },
        { mois: t.chart_avr_objectif, gas: OBJ.gas.target, type: "objectif" },
      ];

  const topGasChart = useMemo(() =>
    refData.top50GAs.slice(0, 15).map((r) => ({
      name: r.name.length > 18 ? r.name.slice(0, 16) + "…" : r.name,
      fullName: r.name,
      current: r.mars, prev: r.prev ?? r.fev,
    })), [refData.top50GAs]);

  // ── Zones géographiques ───────────────────────────────────────────────────
  const ZONE_MAP: Record<string, string> = {
    "DIJON": "Zone Dijon", "LONGVIC": "Zone Dijon", "CHENÔVE": "Zone Dijon",
    "MACON": "Zone Mâcon / Bresse", "BOURG EN BRESSE": "Zone Mâcon / Bresse",
    "SAINT-LAURENT-SUR-SAONE": "Zone Mâcon / Bresse", "MESSEY-SUR-GROSNE": "Zone Mâcon / Bresse",
    "SAINT DENIS LÈS BOURG": "Zone Mâcon / Bresse",
    "CHALON SUR SAONE": "Zone Chalon / Creusot", "CHALON-SUR-SAÔNE": "Zone Chalon / Creusot",
    "LE CREUSOT": "Zone Chalon / Creusot", "AUTUN": "Zone Chalon / Creusot",
    "MONTCEAU-LES-MINES": "Zone Chalon / Creusot",
    "AUXERRE": "Zone Auxerre / Sens", "SENS": "Zone Auxerre / Sens",
    "MIGENNES": "Zone Auxerre / Sens", "AVALLON": "Zone Auxerre / Sens",
    "BLENEAU": "Zone Auxerre / Sens", "VILLENEUVE-SUR-YONNE": "Zone Auxerre / Sens",
    "SAINT-PERE": "Zone Auxerre / Sens",
    "NEVERS": "Zone Nevers / Cosne", "PREMERY": "Zone Nevers / Cosne",
    "COSNE COURS SUR LOIRE": "Zone Nevers / Cosne", "CERCY-LA-TOUR": "Zone Nevers / Cosne",
    "SAINT PIERRE LE MOUTIER": "Zone Nevers / Cosne", "CORBIGNY": "Zone Nevers / Cosne",
  };
  const ZONES_ORDER = ["Zone Dijon", "Zone Mâcon / Bresse", "Zone Chalon / Creusot", "Zone Auxerre / Sens", "Zone Nevers / Cosne"];
  const ZONE_ICONS: Record<string, string> = {
    "Zone Dijon": "🏙️", "Zone Mâcon / Bresse": "🌾", "Zone Chalon / Creusot": "⚓",
    "Zone Auxerre / Sens": "🏛️", "Zone Nevers / Cosne": "🌊",
  };

  // ── Tournée commerciale ───────────────────────────────────────────────────
  interface TourneeStop {
    code: string; name: string; town: string;
    portail: number; gasMars: number; actif: string;
    priority: 1 | 2 | 3 | 4;
    priorityLabel: string; priorityColor: string;
    objectifVisite: string; score: number;
    wazeUrl: string; zone: string;
  }

  const tourneeData = useMemo<TourneeStop[]>(() => {
    const byCode = new Map<string, TourneeStop>();

    // Populate from portailsPlus30 (have portail credit — highest value)
    for (const r of refData.portailsPlus30) {
      let priority: 1 | 2 | 3 | 4;
      let priorityLabel: string;
      let priorityColor: string;
      let objectifVisite: string;
      let score = 0;

      if (r.portail >= PORTAIL_MIN_SIM) {
        priority = 1; priorityLabel = t.prio_sim_elig; priorityColor = "bg-green-100 text-green-700";
        objectifVisite = t.obj_visite_sim(r.portail.toFixed(2), PORTAIL_MIN_SIM);
        score = 100 + r.gasMars;
      } else if (r.portail >= PORTAIL_MIN_SIM - RECHARGE_DEMANDEE) {
        priority = 2; priorityLabel = t.prio_recharge(RECHARGE_DEMANDEE); priorityColor = "bg-orange-100 text-orange-700";
        objectifVisite = t.obj_visite_recharge(RECHARGE_DEMANDEE, r.portail.toFixed(2));
        score = 80 + r.gasMars;
      } else {
        priority = 3; priorityLabel = t.prio_portail_actif; priorityColor = "bg-blue-100 text-blue-700";
        objectifVisite = t.obj_visite_portail(r.portail.toFixed(2));
        score = 60 + r.gasMars;
      }
      if (r.gasMars >= 20) score += 20;
      else if (r.gasMars >= 10) score += 10;
      if (r.actif === "Actif") score += 5;

      const zone = ZONE_MAP[r.town] ?? `📍 ${r.town.charAt(0).toUpperCase() + r.town.slice(1).toLowerCase()}`;
      const wazeUrl = `https://waze.com/ul?q=${encodeURIComponent(r.name + " " + r.town)}&navigate=yes`;
      byCode.set(r.code, { code: r.code, name: r.name, town: r.town, portail: r.portail, gasMars: r.gasMars, actif: r.actif, priority, priorityLabel, priorityColor, objectifVisite, score, wazeUrl, zone });
    }

    // Populate from top50GAs not already added
    for (const r of refData.top50GAs) {
      if (byCode.has(r.code)) {
        const existing = byCode.get(r.code)!;
        existing.score += r.mars >= 20 ? 15 : r.mars >= 10 ? 8 : 3;
        continue;
      }
      const zone = ZONE_MAP[r.town] ?? `📍 ${r.town.charAt(0).toUpperCase() + r.town.slice(1).toLowerCase()}`;
      const wazeUrl = `https://waze.com/ul?q=${encodeURIComponent(r.name + " " + r.town)}&navigate=yes`;
      byCode.set(r.code, {
        code: r.code, name: r.name, town: r.town, portail: r.portail, gasMars: r.mars, actif: r.actif,
        priority: 3, priorityLabel: t.prio_top_performer, priorityColor: "bg-blue-100 text-blue-700",
        objectifVisite: t.obj_visite_top(r.mars),
        score: 50 + r.mars, wazeUrl, zone,
      });
    }

    return Array.from(byCode.values()).sort((a, b) => b.score - a.score);
  }, [refData]);

  // ALL PDV for tour planning city view (uses refData.allPdv if available, falls back to tourneeData)
  const allPdvForTour = useMemo<TourneeStop[]>(() => {
    const source = refData.allPdv;
    if (!source || source.length === 0) return tourneeData; // fallback for old cached data
    return source.map((r) => {
      let priority: 1 | 2 | 3 | 4;
      let priorityLabel: string;
      let priorityColor: string;
      let objectifVisite: string;
      let score = 0;
      if (r.portail >= PORTAIL_MIN_SIM) {
        priority = 1; priorityLabel = t.prio_sim_elig; priorityColor = "bg-green-100 text-green-700";
        objectifVisite = t.obj_visite_sim(r.portail.toFixed(2), PORTAIL_MIN_SIM);
        score = 100 + r.gasMars;
      } else if (r.portail > 30) {
        priority = 2; priorityLabel = t.prio_recharge(RECHARGE_DEMANDEE); priorityColor = "bg-orange-100 text-orange-700";
        objectifVisite = t.obj_visite_recharge(RECHARGE_DEMANDEE, r.portail.toFixed(2));
        score = 80 + r.gasMars;
      } else if (r.portail > 0) {
        priority = 3; priorityLabel = t.prio_portail_actif; priorityColor = "bg-blue-100 text-blue-700";
        objectifVisite = t.obj_visite_portail(r.portail.toFixed(2));
        score = 40 + r.gasMars;
      } else {
        priority = 4; priorityLabel = lang === "fr" ? "Sans portail" : "No portal"; priorityColor = "bg-gray-100 text-gray-500";
        objectifVisite = lang === "fr" ? "Visite de suivi" : "Follow-up visit";
        score = r.gasMars;
      }
      if (r.gasMars >= 20) score += 20;
      else if (r.gasMars >= 10) score += 10;
      if (r.actif === "Actif") score += 5;
      const zone = ZONE_MAP[r.town.toUpperCase()] ?? ZONE_MAP[r.town] ?? `📍 ${r.town.charAt(0).toUpperCase() + r.town.slice(1).toLowerCase()}`;
      const wazeUrl = `https://waze.com/ul?q=${encodeURIComponent(r.name + " " + r.town)}&navigate=yes`;
      return { code: r.code, name: r.name, town: r.town, portail: r.portail, gasMars: r.gasMars, actif: r.actif, priority, priorityLabel, priorityColor, objectifVisite, score, wazeUrl, zone };
    }).sort((a, b) => b.score - a.score);
  }, [refData, tourneeData, t, lang]);

  // Groupement par zone géographique
  const tourneeByZone = useMemo(() => {
    const map = new Map<string, TourneeStop[]>();
    // Pre-populate known zones in order
    for (const z of ZONES_ORDER) map.set(z, []);
    for (const stop of tourneeData) {
      const z = stop.zone;
      if (!map.has(z)) map.set(z, []);
      map.get(z)!.push(stop);
    }
    // Known zones first (with PDVs), then dynamic town-based zones sorted alphabetically
    const knownZones = ZONES_ORDER
      .filter(z => (map.get(z)?.length ?? 0) > 0)
      .map(z => ({ zone: z, stops: map.get(z)! }));
    const dynamicZones = Array.from(map.entries())
      .filter(([z, stops]) => !ZONES_ORDER.includes(z) && stops.length > 0)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([z, stops]) => ({ zone: z, stops }));
    return [...knownZones, ...dynamicZones];
  }, [tourneeData]);

  const filteredTourneeDay = useMemo(() => {
    if (tourneeSearch) {
      const q = tourneeSearch.toLowerCase();
      return tourneeData.filter(r => r.name.toLowerCase().includes(q) || r.town.toLowerCase().includes(q));
    }
    return tourneeByZone[tourneeDay]?.stops ?? [];
  }, [tourneeData, tourneeByZone, tourneeDay, tourneeSearch]);

  const filteredPortails = useMemo(() =>
    refData.portailsPlus30.filter(r =>
      r.name.toLowerCase().includes(portailSearch.toLowerCase()) ||
      r.town.toLowerCase().includes(portailSearch.toLowerCase())
    ), [refData.portailsPlus30, portailSearch]);

  // Plan de tournée — computed values (hooks must be at component level)

  // All distinct cities sorted by avg priority then PDV count — uses ALL PDV
  const tourCities = useMemo(() => {
    const map = new Map<string, { count: number; selectedCount: number; prioritySum: number }>();
    for (const s of allPdvForTour) {
      const key = s.town.toLowerCase();
      if (!map.has(key)) map.set(key, { count: 0, selectedCount: 0, prioritySum: 0 });
      const e = map.get(key)!;
      e.count++;
      e.prioritySum += s.priority;
      if (tourSelected.has(s.code)) e.selectedCount++;
    }
    return Array.from(map.entries())
      .map(([town, e]) => ({
        town,
        displayName: town.split(" ").map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(" "),
        count: e.count,
        selectedCount: e.selectedCount,
        avgPriority: e.prioritySum / e.count,
      }))
      .sort((a, b) => a.avgPriority - b.avgPriority || b.count - a.count);
  }, [allPdvForTour, tourSelected]);

  // PDVs filtered: if active cities chosen → show only those; then optional text filter — ALL PDV
  const filteredTourPdv = useMemo(() => {
    let list = allPdvForTour;
    if (tourActiveCities.size > 0) {
      list = list.filter(s => tourActiveCities.has(s.town.toLowerCase()));
    }
    const q = tourSearch.toLowerCase();
    if (q) list = list.filter(s => s.name.toLowerCase().includes(q) || s.town.toLowerCase().includes(q));
    return list;
  }, [allPdvForTour, tourActiveCities, tourSearch]);

  // Helper: add a city to active cities and pre-select all its PDVs
  const addTourCity = useCallback((town: string) => {
    const key = town.toLowerCase();
    // Only show the city's PDV — do NOT auto-select them; user checks manually
    setTourActiveCities(prev => { const next = new Set(prev); next.add(key); return next; });
    setTourCityInput("");
  }, []);

  // Select all PDV from a given city (up to MAX_STOPS) — uses ALL PDV
  const selectAllCityPdv = useCallback((town: string) => {
    const key = town.toLowerCase();
    setTourSelected(prev => {
      const next = new Set(prev);
      const pdvs = allPdvForTour.filter(s => s.town.toLowerCase() === key);
      let slots = 25 - next.size;
      for (const s of pdvs) { if (!next.has(s.code) && slots > 0) { next.add(s.code); slots--; } }
      return next;
    });
  }, [allPdvForTour]);

  // Deselect all PDV from a given city
  const deselectAllCityPdv = useCallback((town: string) => {
    const key = town.toLowerCase();
    setTourSelected(prev => {
      const next = new Set(prev);
      allPdvForTour.filter(s => s.town.toLowerCase() === key).forEach(s => next.delete(s.code));
      return next;
    });
  }, [allPdvForTour]);

  // Helper: remove a city from active cities and deselect its PDVs
  const removeTourCity = useCallback((town: string) => {
    const key = town.toLowerCase();
    setTourActiveCities(prev => { const next = new Set(prev); next.delete(key); return next; });
    setTourSelected(prev => {
      const next = new Set(prev);
      allPdvForTour.filter(s => s.town.toLowerCase() === key).forEach(s => next.delete(s.code));
      return next;
    });
  }, [allPdvForTour]);

  const tourTotalDist = tourRoute ? Math.round(
    tourRoute.reduce((s, r) => s + (r.distFromPrev ?? 0), 0)
    + (tourRoute[tourRoute.length - 1]?.distToEnd ?? 0)
  ) : 0;
  const tourTotalTime = tourRoute ? (
    tourRoute.reduce((s, r) => s + (r.timeFromPrev ?? 0), 0)
    + (tourRoute[tourRoute.length - 1]?.timeToEnd ?? 0)
  ) : 0;

  const filteredTop50 = useMemo(() =>
    refData.top50GAs.filter(r =>
      r.name.toLowerCase().includes(top50Search.toLowerCase()) ||
      r.town.toLowerCase().includes(top50Search.toLowerCase())
    ), [refData.top50GAs, top50Search]);

  // ── Import handlers ──────────────────────────────────────────────────────

  // Directly applies imported data — no intermediate "confirm" step needed
  const applyImport = useCallback((parsed: DashboardData) => {
    localStorage.setItem("dashboard_imported_data", JSON.stringify(parsed));
    setImportedData(parsed);
    setImportPreview(null);
    setImportSuccess(`${parsed.rep} — ${parsed.label} (${parsed.globalStats.totalPDV} PDV · ${parsed.globalStats.totalGAsMars} GA's)`);
    setTab("apercu");
    setTimeout(() => setImportSuccess(null), 6000);
  }, []);

  const handleFile = useCallback(async (file: File) => {
    if (!file.name.endsWith(".xlsx") && !file.name.endsWith(".xls")) {
      setImportError(t.import_format_error);
      return;
    }
    setImporting(true);
    setImportError(null);
    setImportPreview(null);
    setRawRows(null);
    setAvailableReps([]);
    try {
      const buffer = await file.arrayBuffer();
      const wb = XLSX.read(new Uint8Array(buffer), { type: "array" });
      const sheetName = wb.SheetNames.find(n => n === "DATA") ?? wb.SheetNames[0];
      if (!sheetName) throw new Error(t.import_no_sheet);
      const ws = wb.Sheets[sheetName];
      const rows = XLSX.utils.sheet_to_json(ws, { defval: "" }) as any[];

      // Detect unique commercials in the file
      const repSet = new Set<string>();
      rows.forEach((r: any) => {
        const v = (r.current_region_sales_representatives || "").trim();
        if (v) repSet.add(v);
      });
      const reps = Array.from(repSet).sort();

      // Try current filter
      const filterKey = settings.filter.trim().toLowerCase() || "houehou";
      const matchCount = rows.filter((r: any) =>
        (r.current_region_sales_representatives || "").toLowerCase().includes(filterKey)
      ).length;

      if (reps.length === 1) {
        // Only one commercial in the file — auto-select & auto-confirm immediately
        const onlySettings = { ...settings, filter: reps[0].toLowerCase() };
        const parsed = parseExcelData(rows, onlySettings);
        localStorage.setItem("dashboard_settings", JSON.stringify(onlySettings));
        setSettings(onlySettings);
        setEditSettings(onlySettings);
        applyImport(parsed);
      } else if (matchCount > 0) {
        // Current filter matches someone in the file → auto-select & auto-confirm immediately
        const parsed = parseExcelData(rows, settings);
        applyImport(parsed);
      } else {
        // Filter doesn't match anyone → show picker so each commercial selects themselves
        setRawRows(rows);
        setAvailableReps(reps);
        setTab("import");
      }
    } catch (e: any) {
      setImportError(e.message ?? t.import_read_error);
      setTab("import");
    } finally {
      setImporting(false);
    }
  }, [settings, t, applyImport]);

  const handlePickRep = useCallback((repName: string) => {
    if (!rawRows) return;
    const filter = repName.toLowerCase();
    const parts = repName.trim().split(/\s+/);
    const prenom = parts.length > 1 ? parts[parts.length - 1] : parts[0];
    const nom = parts.length > 1 ? parts.slice(0, parts.length - 1).join(" ") : parts[0];
    const updatedSettings = { ...settings, filter, prenom, nom, centre: settings.centre };
    try {
      const parsed = parseExcelData(rawRows, updatedSettings);
      localStorage.setItem("dashboard_settings", JSON.stringify(updatedSettings));
      setSettings(updatedSettings);
      setEditSettings(updatedSettings);
      setRawRows(null);
      setAvailableReps([]);
      applyImport(parsed);
    } catch (e: any) {
      setImportError(e.message ?? "Impossible de charger les données pour ce commercial.");
    }
  }, [rawRows, settings, applyImport]);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    const file = e.dataTransfer.files[0];
    if (file) handleFile(file);
  }, [handleFile]);

  const handleFileInput = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) handleFile(file);
  }, [handleFile]);

  const confirmImport = useCallback(() => {
    if (!importPreview) return;
    localStorage.setItem("dashboard_imported_data", JSON.stringify(importPreview));
    setImportedData(importPreview);
    setImportPreview(null);
    setTab("apercu");
  }, [importPreview]);

  const clearImport = useCallback(() => {
    localStorage.removeItem("dashboard_imported_data");
    setImportedData(null);
    setImportPreview(null);
  }, []);

  // ── Plan de tournée handlers ──────────────────────────────────────────────
  const handleCoordsFile = useCallback(async (file: File) => {
    try {
      const buffer = await file.arrayBuffer();
      const wb = XLSX.read(new Uint8Array(buffer), { type: "array" });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json(ws, { defval: "" }) as any[];
      const map = new Map<string, { lat: number; lng: number }>();
      for (const row of rows) {
        const code = String(row.code ?? row.Code ?? row.CODE ?? "").trim();
        const lat = parseFloat(row.lat ?? row.Lat ?? row.LAT ?? row.latitude ?? 0);
        const lng = parseFloat(row.lng ?? row.Lng ?? row.LNG ?? row.longitude ?? row.lon ?? 0);
        if (code && !isNaN(lat) && !isNaN(lng) && lat !== 0) map.set(code, { lat, lng });
      }
      setTourCoordsMap(map);
      setTourCoordsLabel(t.tour_coords_loaded(map.size));
    } catch {
      setTourCoordsLabel(null);
    }
  }, [t]);

  const handleOptimize = useCallback(async () => {
    if (tourSelected.size === 0) { setTourError(t.tour_err_no_pdv); return; }
    setTourGeocoding(true);
    setTourError(null);
    setTourRoute(null);
    try {
      // Geocode start and end points
      const geocodeWithFallback = async (query: string): Promise<{ lat: number; lng: number } | null> => {
        const upper = query.toUpperCase().trim();
        if (TOWN_COORDS[upper]) return TOWN_COORDS[upper];
        await sleep(1100);
        return geocodeNominatim(query);
      };

      // Use exact GPS coords from geolocation if available, otherwise geocode the city name
      const startCoords = tourGpsCoords ?? await geocodeWithFallback(tourStart);
      if (!startCoords) { setTourError(t.tour_err_geocoding(tourStart)); setTourGeocoding(false); return; }

      const endCoords = await geocodeWithFallback(tourEnd);
      if (!endCoords) { setTourError(t.tour_err_geocoding(tourEnd)); setTourGeocoding(false); return; }

      // Get coordinates for selected stops — from ALL PDV
      const selectedStops = allPdvForTour.filter(s => tourSelected.has(s.code));
      const stopsWithCoords: (typeof selectedStops[0] & { lat: number; lng: number })[] = [];

      // Track per-town index to spread intra-city stops around centroid
      const townIndexMap = new Map<string, number>();

      for (const stop of selectedStops) {
        // Priority: coords file (exact) > TOWN_COORDS + offset > Nominatim + offset
        if (tourCoordsMap.has(stop.code)) {
          // Exact GPS coords from file — use as-is
          stopsWithCoords.push({ ...stop, ...tourCoordsMap.get(stop.code)! });
        } else {
          const upper = stop.town.toUpperCase();
          const townIdx = townIndexMap.get(upper) ?? 0;
          townIndexMap.set(upper, townIdx + 1);

          if (TOWN_COORDS[upper]) {
            const base = TOWN_COORDS[upper];
            // Apply intra-city offset so same-town PDVs have distinct positions
            const coords = intraCityOffset(base, stop.code, townIdx);
            stopsWithCoords.push({ ...stop, ...coords });
          } else {
            await sleep(1100);
            const base = await geocodeNominatim(stop.town);
            if (!base) { setTourError(t.tour_err_geocoding(stop.town)); setTourGeocoding(false); return; }
            const coords = intraCityOffset(base, stop.code, townIdx);
            stopsWithCoords.push({ ...stop, ...coords });
          }
        }
      }

      // Run nearest-neighbor optimization
      const optimized = nearestNeighbor(startCoords, stopsWithCoords);

      // Compute distances and times — distFromPrev = distance from previous stop (or start) to this stop
      const routeWithDist: RouteStop[] = optimized.map((stop, i) => {
        const prev = i === 0 ? startCoords : optimized[i - 1];
        const { roadKm: distFromPrev, minutes: timeFromPrev } = roadEstimate(haversineKm(prev, stop));
        const isLast = i === optimized.length - 1;
        const { roadKm: distToEnd, minutes: timeToEnd } = isLast
          ? roadEstimate(haversineKm(stop, endCoords))
          : { roadKm: null, minutes: null };
        return {
          code: stop.code, name: stop.name, town: stop.town,
          portail: stop.portail, gasMars: stop.gasMars, actif: stop.actif,
          priority: stop.priority, priorityLabel: stop.priorityLabel, priorityColor: stop.priorityColor,
          wazeUrl: stop.wazeUrl, zone: stop.zone,
          lat: stop.lat, lng: stop.lng,
          distFromPrev,
          timeFromPrev,
          distToEnd,
          timeToEnd,
        };
      });

      setTourRoute(routeWithDist);
    } catch (e: any) {
      setTourError(e.message ?? "Erreur lors de l'optimisation.");
    } finally {
      setTourGeocoding(false);
    }
  }, [tourSelected, allPdvForTour, tourStart, tourEnd, tourCoordsMap, tourGpsCoords, t]);

  const handleGeolocate = useCallback(() => {
    if (!("geolocation" in navigator)) {
      setTourError(t.tour_geolocate_error);
      return;
    }
    setTourGeolocating(true);
    setTourError(null);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const { latitude: lat, longitude: lng } = pos.coords;
        // Save exact GPS coords — used directly by handleOptimize (no city geocoding needed)
        setTourGpsCoords({ lat, lng });
        try {
          const url = `https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lng}&format=json&accept-language=fr`;
          const res = await fetch(url, { headers: { "User-Agent": "DashboardCommercial/1.0" } });
          const data = await res.json();
          const addr = data.address ?? {};
          const city = addr.city ?? addr.town ?? addr.village ?? addr.county ?? addr.municipality ?? "";
          // Display city name in the input for readability, but GPS coords are already stored
          setTourStart(city || `${lat.toFixed(5)}, ${lng.toFixed(5)}`);
        } catch {
          setTourStart(`${lat.toFixed(5)}, ${lng.toFixed(5)}`);
        } finally {
          setTourGeolocating(false);
        }
      },
      () => {
        setTourError(t.tour_geolocate_error);
        setTourGeolocating(false);
      },
      { timeout: 15000, maximumAge: 30000, enableHighAccuracy: true },
    );
  }, [t]);

  const tabs: { id: Tab; label: string; count?: number; dot?: boolean }[] = [
    { id: "apercu",       label: t.tab_apercu },
    { id: "objectifs",    label: t.tab_objectifs,    dot: true },
    { id: "plan",         label: t.tab_plan,          dot: true },
    { id: "tournee",      label: t.tab_tournee,       count: tourneeData.length },
    { id: "plan-tournee", label: t.tab_plan_tournee },
    { id: "portails",     label: t.tab_portails,      count: refData.portailsPlus30.length },
    { id: "top50",        label: t.tab_top50,         count: refData.top50GAs.length },
    { id: "stock",        label: t.tab_stock,         count: refData.globalStats.stockFaibleCount },
    { id: "import",       label: t.tab_import,        dot: importedData !== null },
  ];

  const saveSettings = () => {
    const updated = { ...editSettings };
    localStorage.setItem("dashboard_settings", JSON.stringify(updated));
    setSettings(updated);
    setShowSettings(false);
  };

  const openSettingsPanel = (panel: "commercial" | "objectifs") => {
    setEditSettings({ ...settings });
    setSettingsPanel(panel);
    setShowSettings(true);
  };

  return (
    <div className="min-h-screen bg-gray-50">

      {/* ── Settings Modal ────────────────────────────────────────────────── */}
      {showSettings && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm" onClick={() => setShowSettings(false)}>
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg mx-4 overflow-hidden" onClick={e => e.stopPropagation()}>
            {/* Modal header */}
            <div className="flex items-center gap-3 px-6 py-4 border-b border-gray-100 bg-gray-50">
              <div className="flex gap-1">
                <button onClick={() => setSettingsPanel("commercial")}
                  className={`px-4 py-1.5 rounded-full text-sm font-medium transition-colors ${settingsPanel === "commercial" ? "bg-blue-600 text-white" : "text-gray-500 hover:text-gray-700"}`}>
                  {t.settings_commercial_tab}
                </button>
                <button onClick={() => setSettingsPanel("objectifs")}
                  className={`px-4 py-1.5 rounded-full text-sm font-medium transition-colors ${settingsPanel === "objectifs" ? "bg-blue-600 text-white" : "text-gray-500 hover:text-gray-700"}`}>
                  {t.settings_objectifs_tab}
                </button>
              </div>
              <button onClick={() => setShowSettings(false)} className="ml-auto text-gray-400 hover:text-gray-600 text-xl leading-none">✕</button>
            </div>

            <div className="px-6 py-5 space-y-4">
              {settingsPanel === "commercial" ? (
                <>
                  <p className="text-xs text-gray-400">{t.settings_filter_hint}</p>
                  {([
                    { label: t.settings_prenom, key: "prenom" as keyof Settings },
                    { label: t.settings_nom, key: "nom" as keyof Settings },
                    { label: t.settings_centre, key: "centre" as keyof Settings },
                    { label: t.settings_filter, key: "filter" as keyof Settings },
                  ] as { label: string; key: keyof Settings }[]).map(({ label, key }) => (
                    <div key={key}>
                      <label className="block text-xs font-semibold text-gray-600 mb-1">{label}</label>
                      <input
                        type="text"
                        value={editSettings[key] as string}
                        onChange={e => setEditSettings(p => ({ ...p, [key]: e.target.value }))}
                        className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
                      />
                    </div>
                  ))}
                </>
              ) : (
                <>
                  <p className="text-xs text-gray-400">{lang === "fr" ? "Modifiez les noms, objectifs, poids et proratisation de chaque KPI." : "Edit names, targets, weights and proration for each KPI."}</p>

                  {/* Jours d'absence */}
                  <div className="bg-orange-50 border border-orange-200 rounded-lg p-3 flex items-center gap-3">
                    <span className="text-xl">🏖️</span>
                    <div className="flex-1">
                      <label className="text-xs font-semibold text-orange-700">{lang === "fr" ? "Jours d'absence ce mois" : "Absence days this month"}</label>
                      <div className="flex items-center gap-2 mt-1">
                        <button onClick={() => setEditSettings(p => ({ ...p, joursAbsence: Math.max(0, (p.joursAbsence ?? 0) - 1) }))}
                          className="w-7 h-7 rounded bg-orange-100 hover:bg-orange-200 text-orange-700 font-bold text-sm flex items-center justify-center">−</button>
                        <input type="text" inputMode="numeric" pattern="[0-9]*"
                          value={editSettings.joursAbsence ?? 0}
                          onChange={e => setEditSettings(p => ({ ...p, joursAbsence: Math.min(JOURS_OUVRABLES_AVRIL - 1, Math.max(0, parseInt(e.target.value.replace(/\D/g, ""), 10) || 0)) }))}
                          className="w-14 text-center text-sm font-bold border border-orange-200 rounded px-2 py-1 focus:outline-none focus:ring-2 focus:ring-orange-400"
                        />
                        <button onClick={() => setEditSettings(p => ({ ...p, joursAbsence: Math.min(JOURS_OUVRABLES_AVRIL - 1, (p.joursAbsence ?? 0) + 1) }))}
                          className="w-7 h-7 rounded bg-orange-100 hover:bg-orange-200 text-orange-700 font-bold text-sm flex items-center justify-center">+</button>
                        <span className="text-xs text-orange-600">/ {JOURS_OUVRABLES_AVRIL} {lang === "fr" ? "jours ouvrables" : "working days"} → <strong>{JOURS_OUVRABLES_AVRIL - (editSettings.joursAbsence ?? 0)} {lang === "fr" ? "jours travaillés" : "days worked"}</strong></span>
                      </div>
                    </div>
                  </div>

                  {/* KPI rows */}
                  {([
                    { labelKey: "gasLabel" as keyof Settings, targetKey: "gasTarget" as keyof Settings, weightKey: "gasWeight" as keyof Settings, prorataKey: "gasProrata" as keyof Settings, icon: "📶", defaultLabel: "GA's" },
                    { labelKey: "pdvLabel" as keyof Settings, targetKey: "pdvTarget" as keyof Settings, weightKey: "pdvWeight" as keyof Settings, prorataKey: "pdvProrata" as keyof Settings, icon: "🏪", defaultLabel: "PDV actifs" },
                    { labelKey: "simLabel" as keyof Settings, targetKey: "simTarget" as keyof Settings, weightKey: "simWeight" as keyof Settings, prorataKey: "simProrata" as keyof Settings, icon: "📦", defaultLabel: "SIM Pass" },
                    { labelKey: "plvLabel" as keyof Settings, targetKey: "plvTarget" as keyof Settings, weightKey: "plvWeight" as keyof Settings, prorataKey: "plvProrata" as keyof Settings, icon: "🧩", defaultLabel: "PLV" },
                  ] as { labelKey: keyof Settings; targetKey: keyof Settings; weightKey: keyof Settings; prorataKey: keyof Settings; icon: string; defaultLabel: string }[]).map(({ labelKey, targetKey, weightKey, prorataKey, icon, defaultLabel }) => {
                    const isPro = !!(editSettings[prorataKey] as boolean);
                    const abs = editSettings.joursAbsence ?? 0;
                    const effectiveDays = Math.max(1, JOURS_OUVRABLES_AVRIL - abs);
                    const fullTarget = editSettings[targetKey] as number;
                    const effectiveTarget = isPro ? Math.round(fullTarget * effectiveDays / JOURS_OUVRABLES_AVRIL) : fullTarget;
                    return (
                    <div key={defaultLabel} className="flex items-center gap-3">
                      <span className="text-xl w-8 flex-shrink-0">{icon}</span>
                      <div className="flex-1">
                        <div className="flex gap-2 mb-1">
                          <div className="flex-1">
                            <label className="text-xs text-gray-400">{lang === "fr" ? "Nom" : "Name"}</label>
                            <input type="text"
                              value={(editSettings[labelKey] as string) || defaultLabel}
                              onChange={e => setEditSettings(p => ({ ...p, [labelKey]: e.target.value }))}
                              className="w-full border border-gray-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
                            />
                          </div>
                          <div className="flex-1">
                            <label className="text-xs text-gray-400">{t.settings_objectif}</label>
                            <input type="number" min={0}
                              value={editSettings[targetKey] as number}
                              onChange={e => setEditSettings(p => ({ ...p, [targetKey]: Number(e.target.value) }))}
                              className="w-full border border-gray-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
                            />
                          </div>
                          <div className="w-20">
                            <label className="text-xs text-gray-400">{t.settings_poids}</label>
                            <input type="number" min={0} max={100}
                              value={editSettings[weightKey] as number}
                              onChange={e => setEditSettings(p => ({ ...p, [weightKey]: Number(e.target.value) }))}
                              className="w-full border border-gray-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
                            />
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => setEditSettings(p => ({ ...p, [prorataKey]: !p[prorataKey] }))}
                            className={`relative inline-flex h-5 w-9 flex-shrink-0 rounded-full transition-colors ${isPro ? "bg-orange-500" : "bg-gray-200"}`}
                          >
                            <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform mt-0.5 ${isPro ? "translate-x-4" : "translate-x-0.5"}`} />
                          </button>
                          <span className={`text-xs ${isPro ? "text-orange-600 font-semibold" : "text-gray-400"}`}>
                            {isPro
                              ? (lang === "fr" ? `Proratisé : ${effectiveTarget} (${fullTarget} × ${effectiveDays}/${JOURS_OUVRABLES_AVRIL})` : `Prorated: ${effectiveTarget} (${fullTarget} × ${effectiveDays}/${JOURS_OUVRABLES_AVRIL})`)
                              : (lang === "fr" ? "Non proratisé" : "Not prorated")}
                          </span>
                        </div>
                      </div>
                    </div>
                    );
                  })}
                  <div className="text-right text-xs font-semibold text-gray-500 pt-1">
                    {t.settings_total_poids} : <span className={`${editSettings.gasWeight + editSettings.pdvWeight + editSettings.simWeight + editSettings.plvWeight === 100 ? "text-green-600" : "text-red-500"}`}>
                      {editSettings.gasWeight + editSettings.pdvWeight + editSettings.simWeight + editSettings.plvWeight}%
                    </span>
                  </div>
                </>
              )}
            </div>

            <div className="px-6 pb-5 flex justify-end gap-2">
              <button onClick={() => setShowSettings(false)} className="px-4 py-2 rounded-lg border border-gray-200 text-sm text-gray-600 hover:bg-gray-50">{t.settings_cancel}</button>
              <button onClick={saveSettings} className="px-5 py-2 rounded-lg bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700">{t.settings_save}</button>
            </div>
          </div>
        </div>
      )}

      {/* Header */}
      <div className="bg-white border-b border-gray-200 px-6 py-4">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-4 flex-wrap">
          <div className="min-w-0">
            <h1 className="text-xl font-bold text-gray-900">{t.dashboard_title}</h1>
            <p className="text-sm text-gray-500 mt-0.5 truncate">
              {settings.prenom} {settings.nom} · {settings.centre} · {t.ref_label} : {importedData ? importedData.label : t.ref_default}
            </p>
          </div>
          <div className="flex items-center gap-2 flex-shrink-0">
            <button onClick={toggleLang}
              className="flex items-center gap-1 px-3 py-1.5 rounded-lg border border-gray-200 text-sm font-semibold text-gray-600 hover:bg-gray-50 hover:border-gray-300 transition-colors">
              {lang === "fr" ? "🇬🇧 EN" : "🇫🇷 FR"}
            </button>
            <button onClick={() => openSettingsPanel("commercial")}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-gray-200 text-sm text-gray-600 hover:bg-gray-50 hover:border-gray-300 transition-colors">
              <span>👤</span><span className="hidden sm:inline">{t.btn_commercial}</span>
            </button>
            <button onClick={() => openSettingsPanel("objectifs")}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-blue-200 text-sm text-blue-600 hover:bg-blue-50 hover:border-blue-300 transition-colors">
              <span>🎯</span><span className="hidden sm:inline">{t.btn_objectifs}</span>
            </button>
            <div className={`flex items-center gap-2 bg-gradient-to-r ${scoreBg} text-white px-4 py-2 rounded-lg`}>
              <span className="text-xs font-medium opacity-80">{t.score_label}</span>
              <span className="text-xl font-black">{scoreTotal}/100</span>
            </div>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="bg-white border-b border-gray-200 px-6">
        <div className="max-w-7xl mx-auto flex overflow-x-auto">
          {tabs.map((t) => (
            <button key={t.id} onClick={() => setTab(t.id)}
              className={`flex items-center gap-1.5 px-4 py-3 text-sm font-medium border-b-2 whitespace-nowrap transition-colors ${
                tab === t.id ? "border-blue-600 text-blue-600"
                  : t.dot ? "border-transparent text-orange-600 hover:text-orange-700"
                  : "border-transparent text-gray-500 hover:text-gray-700"
              }`}>
              {t.dot && tab !== t.id && <span className="w-1.5 h-1.5 rounded-full bg-orange-400 flex-shrink-0" />}
              {t.label}
              {t.count !== undefined && (
                <span className={`text-xs px-1.5 py-0.5 rounded-full ${tab === t.id ? "bg-blue-100 text-blue-700" : "bg-gray-100 text-gray-600"}`}>
                  {t.count}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-6 py-6">

        {/* ═══ APERÇU ════════════════════════════════════════════════════════════ */}
        {tab === "apercu" && (
          <div className="space-y-6">
            {/* Import success toast */}
            {importSuccess && (
              <div className="bg-green-50 border border-green-300 rounded-xl px-5 py-3 flex items-center justify-between shadow-sm">
                <div className="flex items-center gap-3">
                  <span className="text-green-600 text-xl">✅</span>
                  <div>
                    <p className="text-green-800 font-semibold text-sm">{lang === "fr" ? "Fichier importé avec succès" : "File imported successfully"}</p>
                    <p className="text-green-600 text-xs mt-0.5">{importSuccess}</p>
                  </div>
                </div>
                <button onClick={() => setImportSuccess(null)} className="text-green-400 hover:text-green-600 text-lg leading-none">✕</button>
              </div>
            )}
            {/* Avril réalisé banner */}
            <div className="bg-gradient-to-r from-slate-700 to-slate-800 rounded-xl p-5 text-white">
              <div className="flex items-start justify-between mb-4">
                <div>
                  <p className="text-slate-300 text-sm font-medium">{t.apercu_score_title}</p>
                  <p className="text-5xl font-black mt-1">{scoreTotal}<span className="text-slate-400 text-2xl">/100</span></p>
                  <p className="text-slate-300 text-sm mt-2">
                    {t.apercu_objectifs_demarres} <span className="text-white font-bold">{avrilRealise.gas} GA's · {avrilRealise.pdv} PDV · {avrilRealise.sim} SIM · {avrilRealise.plv} PLV</span>
                  </p>
                </div>
                <div className="hidden md:block text-right">
                  <div className="text-slate-400 text-xs mb-1">Avril 2026</div>
                  <div className="text-3xl font-black">{avrilRealise.gas}</div>
                  <div className="text-slate-400 text-sm">{t.apercu_gas_realises}</div>
                </div>
              </div>
              <div className="grid grid-cols-4 gap-3">
                {[
                  { label: "GA's", v: avrilRealise.gas, tgt: OBJ.gas.target, pts: Math.round(scoreGas), maxPts: OBJ.gas.weight },
                  { label: "PDV",  v: avrilRealise.pdv, tgt: OBJ.pdv.target, pts: Math.round(scorePdv), maxPts: OBJ.pdv.weight },
                  { label: "SIM",  v: avrilRealise.sim, tgt: OBJ.sim.target, pts: Math.round(scoreSim), maxPts: OBJ.sim.weight },
                  { label: "PLV",  v: avrilRealise.plv, tgt: OBJ.plv.target, pts: Math.round(scorePlv), maxPts: OBJ.plv.weight },
                ].map(x => (
                  <div key={x.label} className="bg-white/10 rounded-lg p-3">
                    <div className="text-white/70 text-xs mb-1">{x.label}</div>
                    <div className="text-white font-bold text-lg">{x.v}<span className="text-white/40 text-xs">/{x.tgt}</span></div>
                    <div className="bg-white/20 rounded-full h-1.5 mt-1">
                      <div className="bg-white rounded-full h-1.5" style={{ width: `${clamp(pct(x.v, x.tgt))}%` }} />
                    </div>
                    <div className="text-white/50 text-xs mt-1">{x.pts}/{x.maxPts} pts</div>
                  </div>
                ))}
              </div>
              {/* Bouton saisie réalisés */}
              <button
                onClick={() => {
                  if (!showRealisesInput) {
                    setRealisesDraft({ gas: String(gasRealise), pdv: String(pdvActifsRealise), sim: String(simRealise), plv: String(plvRealise) });
                  }
                  setShowRealisesInput(v => !v);
                }}
                className="mt-3 w-full flex items-center justify-center gap-2 px-4 py-2 bg-white/10 hover:bg-white/20 text-white text-sm font-semibold rounded-xl border border-white/20 transition-colors"
              >✏️ {lang === "fr" ? "Saisir les réalisés d'avril" : "Enter April actuals"}</button>
              {/* Panneau de saisie unifié — sauvegarde instantanée */}
              {showRealisesInput && (
                <div className="mt-2 bg-white/95 rounded-xl p-4 text-gray-900 shadow-lg">
                  <div className="flex items-center justify-between mb-3">
                    <p className="text-sm font-semibold text-gray-700">
                      📊 {lang === "fr" ? "Réalisés Avril" : "April actuals"}
                    </p>
                    <button onClick={() => setShowRealisesInput(false)} className="text-gray-400 hover:text-gray-600 text-lg leading-none">✕</button>
                  </div>
                  {([
                    { key: "gas" as const, label: OBJ.gas.label, icon: "📶" },
                    { key: "pdv" as const, label: OBJ.pdv.label, icon: "🏪" },
                    { key: "sim" as const, label: OBJ.sim.label, icon: "📦" },
                    { key: "plv" as const, label: OBJ.plv.label, icon: "🧩" },
                  ] as const).map(({ key, label, icon }) => (
                    <div key={key} className="flex items-center gap-2 mb-2">
                      <span className="w-20 text-xs font-medium text-gray-600">{icon} {label}</span>
                      <button
                        onClick={() => saveOneRealise(key, String(Math.max(0, Number(realisesDraft[key]) - 1)))}
                        className="w-8 h-8 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold text-base flex items-center justify-center">−</button>
                      <input
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        value={realisesDraft[key]}
                        onChange={e => setRealisesDraft(d => ({ ...d, [key]: e.target.value.replace(/\D/g, "") }))}
                        onBlur={e => saveOneRealise(key, e.target.value)}
                        className="w-20 text-center text-base font-bold border-2 border-gray-300 rounded-lg py-1 focus:outline-none focus:border-blue-400"
                      />
                      <button
                        onClick={() => saveOneRealise(key, String(Number(realisesDraft[key]) + 1))}
                        className="w-8 h-8 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold text-base flex items-center justify-center">+</button>
                      <span className="text-xs text-gray-400">/ {OBJ[key].target} · {clamp(pct(Number(realisesDraft[key]), OBJ[key].target))}%</span>
                    </div>
                  ))}
                  <p className="text-xs text-gray-400 mt-2">
                    {lang === "fr" ? "Sauvegarde automatique à chaque modification." : "Auto-saved on each change."}
                  </p>
                </div>
              )}
              <p className="text-slate-400 text-xs mt-3">
                {t.apercu_import_cta}{" "}
                <button onClick={() => setTab("import")} className="text-white underline">{t.apercu_import_link}</button>
              </p>
            </div>

            {/* Référence — données du fichier importé ou Mars par défaut */}
            <div className="bg-blue-50 border border-blue-200 rounded-xl p-4">
              <div className="flex items-center justify-between mb-3">
                <p className="text-blue-800 font-semibold text-sm">
                  {importedData
                    ? (lang === "fr" ? `Référence ${importedData.label} — Base de travail` : `${importedData.label} Reference — Working base`)
                    : t.apercu_ref_section}
                </p>
                {!importedData && (
                  <button onClick={() => setTab("import")} className="text-xs text-blue-500 hover:text-blue-700 underline">
                    {lang === "fr" ? "Importer mon fichier →" : "Import my file →"}
                  </button>
                )}
              </div>
              <div className="grid grid-cols-3 md:grid-cols-6 gap-3">
                {[
                  { label: `GA's ${monthShort}`,        v: g.totalGAsMars },
                  { label: lang === "fr" ? "PDV actifs" : "Active POS", v: g.actifsMars },
                  { label: t.apercu_portail_actif,      v: g.portailActive },
                  { label: t.apercu_plv_recharge,       v: g.portailRecharge },
                  { label: t.apercu_portail_30,         v: g.portailsPlus30Count },
                  { label: t.apercu_stock_sim,          v: g.stockFaibleCount },
                ].map(x => (
                  <div key={x.label} className="bg-white rounded-lg border border-blue-100 p-3 text-center">
                    <div className="text-blue-900 font-bold text-xl">{x.v}</div>
                    <div className="text-blue-600 text-xs mt-1">{x.label}</div>
                  </div>
                ))}
              </div>
            </div>

            {/* KPI Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
              <KpiCard label={t.apercu_kpi_total_pdv}   value={g.totalPDV.toLocaleString("fr-FR")} sub={lang === "fr" ? "Points de vente" : "Points of sale"} icon="🏪" />
              <KpiCard label={`ACTIFS ${monthUpper}`}  value={g.actifsMars}                       sub={`${pct(g.actifsMars,g.totalPDV)}% ${lang === "fr" ? "du parc" : "of portfolio"}`} icon="✅" />
              <KpiCard label={`GA'S ${monthUpper}`}   value={g.totalGAsMars.toLocaleString("fr-FR")} sub={`${lang === "fr" ? "GA's générés en" : "GA's generated in"} ${monthShort}`} icon="📶" />
              <KpiCard label={t.apercu_kpi_portail}    value={g.portailActive.toLocaleString("fr-FR")} sub={t.apercu_portail_sub(g.portailActive)} icon="🌐" />
              <KpiCard label={t.apercu_kpi_plv}        value={g.portailRecharge.toLocaleString("fr-FR")} sub={`${lang === "fr" ? "PLV déployés en" : "PLV deployed in"} ${monthShort}`} icon="🧩" />
              <KpiCard label={`QR CODE ${monthUpper}`} value={g.qrCode}                          sub={`${lang === "fr" ? "transactions en" : "transactions in"} ${monthShort}`} icon="📱" />
              <KpiCard label={t.apercu_portail_30}     value={g.portailsPlus30Count}              sub={`${lang === "fr" ? "Solde disponible" : "Available balance"} > 30€`} icon="💰" />
              <KpiCard label={lang === "fr" ? "SIM 0€ (stock)" : "SIM 0€ (stock)"} value={g.totalSim0.toLocaleString("fr-FR")} sub={lang === "fr" ? "Stock théorique" : "Theoretical stock"} icon="📦" />
              <KpiCard label="SIM Pass 9,99€"  value={g.totalSimPass999.toLocaleString("fr-FR")} sub={lang === "fr" ? "Stock théorique" : "Theoretical stock"} icon="📦" />
              <KpiCard label={t.apercu_stock_sim}      value={g.stockFaibleCount}                 sub={lang === "fr" ? "PDV en alerte" : "POS in alert"} icon="⚠️" alert={g.stockFaibleCount > 0} />
            </div>

            {/* Charts */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
                <h2 className="font-semibold text-gray-800 mb-1">{lang === "fr" ? `Évolution GA's — Déc à ${currMonthLabel}` : `GA's Evolution — Dec to ${currMonthLabel}`}</h2>
                <p className="text-xs text-gray-400 mb-4">{isAvril
                  ? (lang === "fr" ? `Historique Déc–${currMonthLabel} + objectif` : `History Dec–${currMonthLabel} + target`)
                  : (lang === "fr" ? `Historique + réalisé avril (${avrilRealise.gas}) + objectif` : `History + April actual (${avrilRealise.gas}) + target`)
                }</p>
                <ResponsiveContainer width="100%" height={220}>
                  <LineChart data={evolutionGAs}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                    <XAxis dataKey="mois" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <ReferenceLine y={OBJ.gas.target} stroke="#3b82f6" strokeDasharray="4 4" label={{ value: "Obj. Avril", fill: "#3b82f6", fontSize: 11 }} />
                    <Line type="monotone" dataKey="gas" stroke="#3b82f6" strokeWidth={2.5} dot={{ fill: "#3b82f6", r: 5 }} name="GA's" />
                  </LineChart>
                </ResponsiveContainer>
              </div>
              <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
                <h2 className="font-semibold text-gray-800 mb-1">{lang === "fr" ? `Top 15 PDV — ${currMonthLabel} vs ${prevMonthLabel}` : `Top 15 POS — ${currMonthLabel} vs ${prevMonthLabel}`}</h2>
                <p className="text-xs text-gray-400 mb-4">{lang === "fr" ? "Meilleurs performers de référence" : "Best reference performers"}</p>
                <ResponsiveContainer width="100%" height={220}>
                  <BarChart data={topGasChart} layout="vertical">
                    <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" horizontal={false} />
                    <XAxis type="number" tick={{ fontSize: 11 }} />
                    <YAxis dataKey="name" type="category" tick={{ fontSize: 10 }} width={100} />
                    <Tooltip formatter={(v, n) => [v, n === "current" ? currMonthLabel : prevMonthLabel]} labelFormatter={(l) => topGasChart.find(r => r.name === l)?.fullName ?? l} />
                    <Legend formatter={(v) => v === "current" ? currMonthLabel : prevMonthLabel} />
                    <Bar dataKey="prev"    fill="#bfdbfe" radius={[0,3,3,0]} name="prev" />
                    <Bar dataKey="current" fill="#3b82f6" radius={[0,3,3,0]} name="current" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        )}

        {/* ═══ OBJECTIFS AVRIL ═══════════════════════════════════════════════════ */}
        {tab === "objectifs" && (
          <div className="space-y-6">
            <div className={`bg-gradient-to-r ${scoreBg} rounded-xl p-6 text-white flex items-center justify-between`}>
              <div>
                <p className="text-white/80 text-sm">{t.obj_score_title}</p>
                <p className="text-6xl font-black mt-1">{scoreTotal}<span className="text-3xl text-white/60">/100</span></p>
                <p className="text-white/70 text-sm mt-2">{t.obj_import_hint}</p>
              </div>
              <div className="hidden md:block w-32 h-32 rounded-full border-4 border-white/20 flex items-center justify-center bg-white/10">
                <span className="text-4xl font-black">{scoreTotal}%</span>
              </div>
            </div>

            {/* Bandeau proratisation */}
            {joursAbsence > 0 && (
              <div className="bg-orange-50 border border-orange-200 rounded-xl p-3 flex items-center gap-3">
                <span className="text-xl">🏖️</span>
                <div className="text-sm text-orange-700">
                  <strong>{joursAbsence} {lang === "fr" ? "jour(s) d'absence" : "day(s) absent"}</strong> → {joursTravailles}/{JOURS_OUVRABLES_AVRIL} {lang === "fr" ? "jours travaillés" : "days worked"}.
                  {" "}{lang === "fr" ? "Objectifs proratisés :" : "Prorated targets:"}{" "}
                  {([
                    { k: "gas" as const, o: OBJ.gas },
                    { k: "pdv" as const, o: OBJ.pdv },
                    { k: "sim" as const, o: OBJ.sim },
                    { k: "plv" as const, o: OBJ.plv },
                  ]).filter(x => x.o.prorata).map(x => `${x.o.label} ${x.o.target}`).join(", ") || (lang === "fr" ? "aucun" : "none")}
                </div>
              </div>
            )}

            {/* Boutons saisie réalisés + modifier KPI — onglet Objectifs */}
            <div className="flex gap-3">
              <button
                onClick={() => {
                  if (!showRealisesInput) {
                    setRealisesDraft({ gas: String(gasRealise), pdv: String(pdvActifsRealise), sim: String(simRealise), plv: String(plvRealise) });
                  }
                  setShowRealisesInput(v => !v);
                }}
                className="flex-1 flex items-center justify-center gap-2 px-4 py-3 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-xl transition-colors"
              >✏️ {lang === "fr" ? "Saisir les réalisés" : "Enter actuals"}</button>
              <button
                onClick={() => openSettingsPanel("objectifs")}
                className="flex items-center justify-center gap-2 px-4 py-3 bg-gray-100 hover:bg-gray-200 text-gray-700 text-sm font-semibold rounded-xl border border-gray-200 transition-colors"
              >⚙️ {lang === "fr" ? "Modifier les KPI" : "Edit KPIs"}</button>
            </div>
            <div>
              {showRealisesInput && (
                <div className="mt-2 bg-white rounded-xl border border-blue-200 shadow-md p-4">
                  <div className="flex items-center justify-between mb-3">
                    <p className="text-sm font-semibold text-gray-700">📊 {lang === "fr" ? "Réalisés Avril" : "April actuals"}</p>
                    <button onClick={() => setShowRealisesInput(false)} className="text-gray-400 hover:text-gray-600 text-lg leading-none">✕</button>
                  </div>
                  {([
                    { key: "gas" as const, label: OBJ.gas.label, icon: "📶", tgt: OBJ.gas.target },
                    { key: "pdv" as const, label: OBJ.pdv.label, icon: "🏪", tgt: OBJ.pdv.target },
                    { key: "sim" as const, label: OBJ.sim.label, icon: "📦", tgt: OBJ.sim.target },
                    { key: "plv" as const, label: OBJ.plv.label, icon: "🧩", tgt: OBJ.plv.target },
                  ] as const).map(({ key, label, icon, tgt }) => (
                    <div key={key} className="flex items-center gap-2 mb-3">
                      <span className="w-24 text-xs font-medium text-gray-600">{icon} {label}</span>
                      <button
                        onClick={() => saveOneRealise(key, String(Math.max(0, Number(realisesDraft[key]) - 1)))}
                        className="w-8 h-8 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold text-base flex items-center justify-center">−</button>
                      <input
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        value={realisesDraft[key]}
                        onChange={e => setRealisesDraft(d => ({ ...d, [key]: e.target.value.replace(/\D/g, "") }))}
                        onBlur={e => saveOneRealise(key, e.target.value)}
                        className="w-20 text-center text-base font-bold border-2 border-gray-300 rounded-lg py-1 focus:outline-none focus:border-blue-400"
                      />
                      <button
                        onClick={() => saveOneRealise(key, String(Number(realisesDraft[key]) + 1))}
                        className="w-8 h-8 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold text-base flex items-center justify-center">+</button>
                      <span className="text-xs text-gray-400">/ {tgt} · {clamp(pct(Number(realisesDraft[key]), tgt))}%</span>
                    </div>
                  ))}
                  <p className="text-xs text-gray-400 mt-1">
                    {lang === "fr" ? "Sauvegarde automatique à chaque modification." : "Auto-saved on each change."}
                  </p>
                </div>
              )}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {[
                { obj: OBJ.gas, v: avrilRealise.gas, note: t.obj_note_gas(OBJ.gas.target) },
                { obj: OBJ.pdv, v: avrilRealise.pdv, note: t.obj_note_pdv(OBJ.pdv.target) },
                { obj: OBJ.sim, v: avrilRealise.sim, note: t.obj_note_sim(OBJ.sim.target) },
                { obj: OBJ.plv, v: avrilRealise.plv, note: t.obj_note_plv(OBJ.plv.target) },
              ].map(({ obj, v, note }) => {
                const p = clamp(pct(v, obj.target));
                const manque = Math.max(0, obj.target - v);
                return (
                  <div key={obj.label} className="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
                    <div className="flex items-center justify-between mb-3">
                      <div className="flex items-center gap-2">
                        <span className="text-2xl">{obj.icon}</span>
                        <div>
                          <div className="font-semibold text-gray-900 text-sm">{obj.label}</div>
                          <div className="text-xs text-gray-400">{t.obj_poids} : {obj.weight}%</div>
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-2xl font-black" style={{ color: obj.color }}>{p}%</div>
                        <div className="text-xs text-gray-400">{t.obj_atteint}</div>
                      </div>
                    </div>
                    <ProgressBar value={v} max={obj.target} color={obj.color} />
                    <div className="flex justify-between mt-2 text-xs">
                      <span className="text-gray-500"><span className="font-bold text-gray-800">{v}</span> / {obj.target}{obj.prorata && joursAbsence > 0 && <span className="text-orange-500 ml-1" title={lang === "fr" ? `Objectif initial : ${obj.targetFull}` : `Original target: ${obj.targetFull}`}>(proratisé)</span>}</span>
                      {manque > 0 ? <span className="text-orange-500 font-medium">−{manque} {t.obj_a_realiser}</span>
                        : <span className="text-green-600 font-bold">{t.obj_done}</span>}
                    </div>
                    <p className="text-xs text-gray-400 italic mt-2">{note}</p>
                  </div>
                );
              })}
            </div>

            <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
              <h2 className="font-semibold text-gray-800 mb-4">{t.obj_decomp_title}</h2>
              <div className="space-y-4">
                {[
                  { ...OBJ.gas, pts: Math.round(scoreGas), v: avrilRealise.gas },
                  { ...OBJ.pdv, pts: Math.round(scorePdv), v: avrilRealise.pdv },
                  { ...OBJ.sim, pts: Math.round(scoreSim), v: avrilRealise.sim },
                  { ...OBJ.plv, pts: Math.round(scorePlv), v: avrilRealise.plv },
                ].map(o => (
                  <div key={o.label} className="flex items-center gap-4">
                    <span className="text-xl w-8">{o.icon}</span>
                    <div className="flex-1">
                      <div className="flex justify-between mb-1">
                        <span className="text-sm font-medium text-gray-700">{o.label}</span>
                        <span className="text-sm font-bold" style={{ color: o.color }}>{o.pts}/{o.weight} pts</span>
                      </div>
                      <ProgressBar value={o.v} max={o.target} color={o.color} />
                      <div className="flex justify-between mt-1 text-xs text-gray-400">
                        <span>{t.obj_realise} : {o.v}</span>
                        <span>{t.settings_objectif} : {o.target} ({t.obj_poids} {o.weight}%)</span>
                      </div>
                    </div>
                  </div>
                ))}
                <div className="border-t border-gray-100 pt-4 flex items-center justify-between">
                  <span className="font-bold text-gray-800">{t.settings_total_poids}</span>
                  <span className={`text-2xl font-black ${scoreColor}`}>{scoreTotal}/100</span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ═══ PLAN D'ACTION ══════════════════════════════════════════════════════ */}
        {tab === "plan" && (
          <div className="space-y-5">

            {/* Header */}
            <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
              <h2 className="text-lg font-bold text-gray-900">{t.plan_title}</h2>
              <p className="text-sm text-gray-500 mt-1">
                {JOURS_OUVRABLES_AVRIL} {t.plan_jours} · 4 {t.plan_semaines} · {t.plan_sim_cond} {PORTAIL_MIN_SIM}€
              </p>
            </div>

            {/* Cadence journalière */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              {[
                { label: t.plan_gas_jour,  value: gasParJour,                    sub: t.plan_gas_jour_sub(OBJ.gas.target, JOURS_OUVRABLES_AVRIL), color: "text-blue-600",   bg: "bg-blue-50",   border: "border-blue-200" },
                { label: t.plan_pdv_sem,   value: pdvParSemaine,                 sub: t.plan_pdv_sem_sub(OBJ.pdv.target),         color: "text-green-600",  bg: "bg-green-50",  border: "border-green-200" },
                { label: t.plan_sim_sem,   value: simParSemaine,                 sub: t.plan_sim_sem_sub(OBJ.sim.target),         color: "text-purple-600", bg: "bg-purple-50", border: "border-purple-200" },
                { label: t.plan_plv_sem,   value: Math.ceil(OBJ.plv.target / 4), sub: t.plan_plv_sem_sub(OBJ.plv.target),         color: "text-amber-600",  bg: "bg-amber-50",  border: "border-amber-200" },
              ].map(x => (
                <div key={x.label} className={`${x.bg} border ${x.border} rounded-xl p-4 text-center`}>
                  <div className={`text-3xl font-black ${x.color}`}>{x.value}</div>
                  <div className={`text-sm font-semibold ${x.color} mt-1`}>{x.label}</div>
                  <div className="text-xs text-gray-500 mt-1">{x.sub}</div>
                </div>
              ))}
            </div>

            {/* Baromètre de pace semainier */}
            <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
              <h3 className="font-bold text-gray-900 mb-4">📈 {t.plan_barometre_title}</h3>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-gray-100">
                      <th className="py-2 px-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide">{t.plan_semaine}</th>
                      <th className="py-2 px-3 text-center text-xs font-semibold text-blue-600 uppercase tracking-wide">GA's</th>
                      <th className="py-2 px-3 text-center text-xs font-semibold text-green-600 uppercase tracking-wide">{t.plan_pdv_actifs}</th>
                      <th className="py-2 px-3 text-center text-xs font-semibold text-purple-600 uppercase tracking-wide">SIM Pass</th>
                      <th className="py-2 px-3 text-center text-xs font-semibold text-amber-600 uppercase tracking-wide">PLV</th>
                    </tr>
                  </thead>
                  <tbody>
                    {planSemaines.map((s, i) => {
                      const c = planCibles[i];
                      const isLast = i === planSemaines.length - 1;
                      return (
                        <tr key={s.label} className={`border-b border-gray-50 ${isLast ? "bg-gray-50 font-semibold" : ""}`}>
                          <td className="py-3 px-3">
                            <div className="font-semibold text-gray-800 text-sm">{s.label}</div>
                            <div className="text-xs text-gray-400">{s.jours} {t.plan_jours}</div>
                          </td>
                          {[
                            { val: c.gas,  obj: OBJ.gas.target,  color: "bg-blue-100 text-blue-700" },
                            { val: c.pdv,  obj: OBJ.pdv.target,  color: "bg-green-100 text-green-700" },
                            { val: c.sim,  obj: OBJ.sim.target,  color: "bg-purple-100 text-purple-700" },
                            { val: c.plv,  obj: OBJ.plv.target,  color: "bg-amber-100 text-amber-700" },
                          ].map((k, ki) => (
                            <td key={ki} className="py-3 px-3 text-center">
                              <span className={`inline-block px-2.5 py-1 rounded-lg text-sm font-bold ${k.color}`}>
                                {k.val}
                              </span>
                              {isLast && <div className="text-xs text-gray-400 mt-1">/{k.obj}</div>}
                            </td>
                          ))}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Top 5 actions immédiates */}
            <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
              <h3 className="font-bold text-gray-900 mb-4">🎯 {t.plan_top5_title}</h3>
              <div className="space-y-3">
                {[
                  {
                    rank: 1, color: "bg-red-500", badgeColor: "bg-red-50 border-red-200",
                    title: t.top5_a1_title(g.stockFaibleCount),
                    detail: t.top5_a1_detail,
                    icon: "📦",
                  },
                  {
                    rank: 2, color: "bg-green-500", badgeColor: "bg-green-50 border-green-200",
                    title: t.top5_a2_title(portailEligibles35, PORTAIL_MIN_SIM),
                    detail: t.top5_a2_detail(portailEligibles35, Math.ceil(OBJ.sim.target/Math.max(portailEligibles35,1)*100)),
                    icon: "📶",
                  },
                  {
                    rank: 3, color: "bg-blue-500", badgeColor: "bg-blue-50 border-blue-200",
                    title: t.top5_a3_title(refData.top50GAs.length),
                    detail: t.top5_a3_detail(refData.top50GAs.reduce((s,r)=>s+r.mars,0)),
                    icon: "🏆",
                  },
                  {
                    rank: 4, color: "bg-orange-500", badgeColor: "bg-orange-50 border-orange-200",
                    title: t.top5_a4_title(RECHARGE_DEMANDEE, portailProche35, PORTAIL_MIN_SIM),
                    detail: t.top5_a4_detail(portailProche35),
                    icon: "⚡",
                  },
                  {
                    rank: 5, color: "bg-amber-400", badgeColor: "bg-amber-50 border-amber-200",
                    title: t.top5_a5_title(g.inactifsAvecPortail),
                    detail: t.top5_a5_detail,
                    icon: "🔄",
                  },
                ].map(a => (
                  <div key={a.rank} className={`border rounded-xl p-4 flex items-start gap-4 ${a.badgeColor}`}>
                    <div className={`${a.color} text-white rounded-full w-8 h-8 flex items-center justify-center flex-shrink-0 font-black text-sm`}>{a.rank}</div>
                    <div className="text-2xl flex-shrink-0">{a.icon}</div>
                    <div>
                      <div className="font-semibold text-gray-900 text-sm">{a.title}</div>
                      <div className="text-xs text-gray-600 mt-1">{a.detail}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Checklist interactive 4 semaines */}
            <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
              <div className="flex items-center justify-between flex-wrap gap-3 mb-4">
                <h3 className="font-bold text-gray-900">✅ {t.plan_checklist_title}</h3>
                <div className="flex items-center gap-2">
                  <div className="text-sm text-gray-500">{planChecklist[planSem].filter(x => checked[x.key]).length}/{planChecklist[planSem].length} actions</div>
                  <div className="w-24 h-2.5 bg-gray-100 rounded-full overflow-hidden">
                    <div className="h-full bg-green-500 rounded-full transition-all" style={{ width: `${planChecklist[planSem].length > 0 ? Math.round(planChecklist[planSem].filter(x => checked[x.key]).length / planChecklist[planSem].length * 100) : 0}%` }} />
                  </div>
                  <span className="text-sm font-bold text-green-600">{planChecklist[planSem].length > 0 ? Math.round(planChecklist[planSem].filter(x => checked[x.key]).length / planChecklist[planSem].length * 100) : 0}%</span>
                </div>
              </div>
              {/* Sélecteur semaine */}
              <div className="flex flex-wrap gap-2 mb-5">
                {planSemaines.map((s, i) => {
                  const done = planChecklist[i].filter(x => checked[x.key]).length;
                  const tot = planChecklist[i].length;
                  return (
                    <button key={i} onClick={() => setPlanSem(i)}
                      className={`flex flex-col items-start px-4 py-2.5 rounded-xl border-2 transition-all ${planSem === i ? "border-blue-600 bg-blue-50" : "border-gray-200 bg-gray-50 hover:border-blue-300"}`}>
                      <span className={`font-bold text-sm ${planSem === i ? "text-blue-700" : "text-gray-700"}`}>{s.label}</span>
                      <span className={`text-xs ${done === tot ? "text-green-600 font-semibold" : "text-gray-400"}`}>{done}/{tot} ✓</span>
                    </button>
                  );
                })}
              </div>
              {/* Items checklist */}
              <div className="space-y-2">
                {planChecklist[planSem].map(item => (
                  <label key={item.key} className={`flex items-start gap-3 p-3 rounded-xl cursor-pointer transition-colors ${checked[item.key] ? "bg-green-50 border border-green-200" : "bg-gray-50 border border-gray-100 hover:bg-blue-50 hover:border-blue-200"}`}>
                    <input type="checkbox" checked={!!checked[item.key]} onChange={() => toggleCheck(item.key)}
                      className="w-5 h-5 rounded accent-green-500 flex-shrink-0 mt-0.5 cursor-pointer" />
                    <span className="text-lg flex-shrink-0">{item.icon}</span>
                    <span className={`text-sm font-medium ${checked[item.key] ? "line-through text-gray-400" : "text-gray-800"}`}>{item.label}</span>
                  </label>
                ))}
                {/* Reset bouton */}
                {planChecklist[planSem].some(x => checked[x.key]) && (
                  <button onClick={() => {
                    const next = { ...checked };
                    planChecklist[planSem].forEach(x => { delete next[x.key]; });
                    setChecked(next);
                    localStorage.setItem("plan_checklist", JSON.stringify(next));
                  }} className="text-xs text-gray-400 hover:text-red-500 mt-2 underline">
                    {t.plan_reset_week}
                  </button>
                )}
              </div>
            </div>

            {/* Axe 1 — GA's */}
            <div className="bg-white rounded-xl border-l-4 border-blue-500 shadow-sm p-5">
              <div className="flex items-start gap-4">
                <div className="bg-blue-100 rounded-lg p-3 text-2xl flex-shrink-0">📶</div>
                <div className="flex-1">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <h3 className="font-bold text-gray-900">{t.plan_gas_axe_title(OBJ.gas.target, OBJ.gas.weight)}</h3>
                    <Badge color="bg-blue-100 text-blue-700">{t.plan_gas_day_badge(gasParJour)}</Badge>
                  </div>
                  <div className="mt-3 space-y-2 text-sm">
                    <div className="flex items-start gap-2">
                      <span className="text-blue-500 font-bold flex-shrink-0 mt-0.5">1.</span>
                      <span className="text-gray-700"><strong>{t.plan_gas_p1_title(refData.top50GAs.length)}</strong>{t.plan_gas_p1_text(refData.top50GAs.length, refData.top50GAs.reduce((s,r)=>s+r.mars,0))}</span>
                    </div>
                    <div className="flex items-start gap-2">
                      <span className="text-blue-500 font-bold flex-shrink-0 mt-0.5">2.</span>
                      <span className="text-gray-700"><strong>{t.plan_gas_p2_title(g.inactifsAvecPortail)}</strong>{t.plan_gas_p2_text(g.inactifsAvecPortail, Math.round(g.inactifsAvecPortail / OBJ.gas.target * 100))}</span>
                    </div>
                    <div className="flex items-start gap-2">
                      <span className="text-blue-500 font-bold flex-shrink-0 mt-0.5">3.</span>
                      <span className="text-gray-700"><strong>{t.plan_gas_p3_title}</strong>{t.plan_gas_p3_text(g.portailsPlus30Count)}</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Axe 2 — PDV actifs */}
            <div className="bg-white rounded-xl border-l-4 border-green-500 shadow-sm p-5">
              <div className="flex items-start gap-4">
                <div className="bg-green-100 rounded-lg p-3 text-2xl flex-shrink-0">🏪</div>
                <div className="flex-1">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <h3 className="font-bold text-gray-900">{t.plan_pdv_axe_title(OBJ.pdv.target, OBJ.pdv.weight)}</h3>
                    <Badge color="bg-green-100 text-green-700">{t.plan_pdv_week_badge(pdvParSemaine)}</Badge>
                  </div>
                  <div className="mt-3 space-y-2 text-sm">
                    <div className="flex items-start gap-2">
                      <span className="text-green-500 font-bold flex-shrink-0 mt-0.5">1.</span>
                      <span className="text-gray-700"><strong>{t.plan_pdv_p1_title}</strong>{t.plan_pdv_p1_text(g.actifsMars)}</span>
                    </div>
                    <div className="flex items-start gap-2">
                      <span className="text-green-500 font-bold flex-shrink-0 mt-0.5">2.</span>
                      <span className="text-gray-700"><strong>{t.plan_pdv_p2_title(pdvParSemaine)}</strong>{t.plan_pdv_p2_text}</span>
                    </div>
                    <div className="flex items-start gap-2">
                      <span className="text-green-500 font-bold flex-shrink-0 mt-0.5">3.</span>
                      <span className="text-gray-700"><strong>{t.plan_pdv_p3_title(g.portailActive)}</strong>{t.plan_pdv_p3_text}</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Axe 3 — SIM Pass */}
            <div className="bg-white rounded-xl border-l-4 border-purple-500 shadow-sm p-5">
              <div className="flex items-start gap-4">
                <div className="bg-purple-100 rounded-lg p-3 text-2xl flex-shrink-0">📦</div>
                <div className="flex-1">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <h3 className="font-bold text-gray-900">{t.plan_sim_axe_title(OBJ.sim.target, OBJ.sim.weight)}</h3>
                    <Badge color="bg-purple-100 text-purple-700">{t.plan_sim_week_badge(simParSemaine)}</Badge>
                  </div>
                  <div className="mt-3 space-y-2 text-sm">
                    <div className="flex items-start gap-2 p-3 bg-amber-50 border border-amber-200 rounded-lg">
                      <span className="text-amber-500 font-bold flex-shrink-0">⚡</span>
                      <span className="text-gray-700">
                        <strong>{t.plan_sim_condition(PORTAIL_MIN_SIM)}</strong>
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-3 my-2">
                      <div className="bg-green-50 border border-green-200 rounded-lg p-3 text-center">
                        <div className="text-green-700 font-black text-2xl">{portailEligibles35}</div>
                        <div className="text-green-700 text-xs font-medium mt-1">{t.plan_sim_elig_now}</div>
                        <div className="text-green-600 text-xs">{t.col_dispo} ≥ {PORTAIL_MIN_SIM}€</div>
                      </div>
                      <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-3 text-center">
                        <div className="text-yellow-700 font-black text-2xl">{portailProche35}</div>
                        <div className="text-yellow-700 text-xs font-medium mt-1">{t.plan_sim_at_topup(RECHARGE_DEMANDEE)}</div>
                        <div className="text-yellow-600 text-xs">{t.plan_sim_range(PORTAIL_MIN_SIM - RECHARGE_DEMANDEE, PORTAIL_MIN_SIM)}</div>
                      </div>
                      <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 text-center">
                        <div className="text-blue-700 font-black text-2xl">{portailEligibles35 + portailProche35}</div>
                        <div className="text-blue-700 text-xs font-medium mt-1">{t.plan_sim_total_mob}</div>
                        <div className="text-blue-600 text-xs">{t.plan_sim_total_sub(portailProche35, RECHARGE_DEMANDEE)}</div>
                      </div>
                    </div>
                    <div className="flex items-start gap-2">
                      <span className="text-purple-500 font-bold flex-shrink-0 mt-0.5">1.</span>
                      <span className="text-gray-700"><strong>{t.plan_sim_p1_title(portailEligibles35)}</strong>{t.plan_sim_p1_text(portailEligibles35, OBJ.sim.target, Math.ceil(OBJ.sim.target/Math.max(portailEligibles35,1)*100))}</span>
                    </div>
                    <div className="flex items-start gap-2">
                      <span className="text-purple-500 font-bold flex-shrink-0 mt-0.5">2.</span>
                      <span className="text-gray-700"><strong>{t.plan_sim_p2_title(RECHARGE_DEMANDEE, portailProche35)}</strong>{t.plan_sim_p2_text}</span>
                    </div>
                    <div className="flex items-start gap-2">
                      <span className="text-red-500 font-bold flex-shrink-0 mt-0.5">⚠</span>
                      <span className="text-gray-700"><strong>{t.plan_sim_p3_title(g.stockFaibleCount)}</strong>{t.plan_sim_p3_text}</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Axe 4 — PLV */}
            <div className="bg-white rounded-xl border-l-4 border-amber-500 shadow-sm p-5">
              <div className="flex items-start gap-4">
                <div className="bg-amber-100 rounded-lg p-3 text-2xl flex-shrink-0">🧩</div>
                <div className="flex-1">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <h3 className="font-bold text-gray-900">{t.plan_plv_axe_title(OBJ.plv.target, OBJ.plv.weight)}</h3>
                    <Badge color="bg-amber-100 text-amber-700">{t.plan_plv_week_badge(Math.ceil(OBJ.plv.target / 4))}</Badge>
                  </div>
                  <div className="mt-3 space-y-2 text-sm">
                    <div className="flex items-start gap-2">
                      <span className="text-amber-500 font-bold flex-shrink-0 mt-0.5">1.</span>
                      <span className="text-gray-700"><strong>{t.plan_plv_p1_title}</strong>{t.plan_plv_p1_text(OBJ.plv.target, Math.ceil(OBJ.plv.target / 4))}</span>
                    </div>
                    <div className="flex items-start gap-2">
                      <span className="text-amber-500 font-bold flex-shrink-0 mt-0.5">2.</span>
                      <span className="text-gray-700"><strong>{t.plan_plv_p2_title(g.portailActive - g.portailRecharge)}</strong>{t.plan_plv_p2_text}</span>
                    </div>
                    <div className="flex items-start gap-2">
                      <span className="text-amber-500 font-bold flex-shrink-0 mt-0.5">3.</span>
                      <span className="text-gray-700"><strong>{t.plan_plv_p3_title}</strong>{t.plan_plv_p3_text(PORTAIL_MIN_SIM)}</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Planning 4 semaines */}
            <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
              <h3 className="font-bold text-gray-900 mb-4">{t.plan_planning_title}</h3>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                {[
                  { sem: t.plan_s1_sem, focus: t.plan_s1_focus, actions: [t.plan_s1_a1(g.stockFaibleCount), t.plan_s1_a2(portailEligibles35), t.plan_s1_a3], color: "border-red-300 bg-red-50" },
                  { sem: t.plan_s2_sem, focus: t.plan_s2_focus, actions: [t.plan_s2_a1(RECHARGE_DEMANDEE, portailProche35), t.plan_s2_a2, t.plan_s2_a3], color: "border-orange-300 bg-orange-50" },
                  { sem: t.plan_s3_sem, focus: t.plan_s3_focus, actions: [t.plan_s3_a1, t.plan_s3_a2(OBJ.plv.target), t.plan_s3_a3], color: "border-blue-300 bg-blue-50" },
                  { sem: t.plan_s4_sem, focus: t.plan_s4_focus, actions: [t.plan_s4_a1, t.plan_s4_a2(OBJ.gas.target), t.plan_s4_a3], color: "border-green-300 bg-green-50" },
                ].map(s => (
                  <div key={s.sem} className={`border rounded-xl p-4 ${s.color}`}>
                    <div className="font-bold text-gray-800 text-sm">{s.sem}</div>
                    <div className="text-xs text-gray-600 font-medium mt-1 mb-2">{s.focus}</div>
                    <ul className="space-y-1">
                      {s.actions.map((a, i) => (
                        <li key={i} className="flex items-start gap-1.5 text-xs text-gray-700">
                          <span className="text-gray-400 flex-shrink-0">•</span>{a}
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* ═══ IMPORT ════════════════════════════════════════════════════════════ */}
        {tab === "import" && (
          <div className="space-y-6 max-w-2xl mx-auto">
            <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
              <h2 className="text-lg font-bold text-gray-900">{t.import_title}</h2>
              <p className="text-sm text-gray-500 mt-1">
                {t.import_desc(settings.prenom, settings.nom)}
              </p>
            </div>

            {/* Drop zone */}
            {!importPreview && availableReps.length === 0 && (
              <div
                onDrop={handleDrop}
                onDragOver={e => e.preventDefault()}
                onClick={() => fileRef.current?.click()}
                className="border-2 border-dashed border-blue-300 rounded-xl p-10 text-center cursor-pointer hover:border-blue-500 hover:bg-blue-50 transition-colors"
              >
                <div className="text-4xl mb-3">📂</div>
                <p className="text-gray-700 font-medium">{t.import_drop}</p>
                <p className="text-gray-400 text-sm mt-1">{t.import_click}</p>
                <p className="text-gray-300 text-xs mt-3">{t.import_formats}</p>
                <input ref={fileRef} type="file" accept=".xlsx,.xls" className="hidden" onChange={handleFileInput} />
              </div>
            )}

            {importing && (
              <div className="bg-blue-50 border border-blue-200 rounded-xl p-6 text-center">
                <div className="text-2xl mb-2 animate-pulse">⏳</div>
                <p className="text-blue-700 font-medium">{t.import_loading}</p>
              </div>
            )}

            {importError && (
              <div className="bg-red-50 border border-red-200 rounded-xl p-5">
                <p className="text-red-700 font-semibold">{t.import_error_title}</p>
                <p className="text-red-600 text-sm mt-1">{importError}</p>
                <button onClick={() => { setImportError(null); fileRef.current?.click(); }}
                  className="mt-3 text-sm text-blue-600 underline">{t.import_retry}</button>
              </div>
            )}

            {/* Sélecteur de commercial — si le filtre ne correspond pas */}
            {availableReps.length > 0 && !importPreview && (
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-5 space-y-4">
                <div>
                  <p className="text-amber-800 font-bold text-base">{t.import_who}</p>
                  <p className="text-amber-700 text-sm mt-1">
                    {t.import_not_found(settings.prenom, settings.nom)}
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {availableReps.map(rep => (
                    <button key={rep} onClick={() => handlePickRep(rep)}
                      className="text-left px-4 py-3 bg-white border border-amber-200 rounded-lg hover:border-blue-400 hover:bg-blue-50 transition-colors">
                      <span className="text-sm font-medium text-gray-800 capitalize">{rep.toLowerCase()}</span>
                    </button>
                  ))}
                </div>
                <button onClick={() => { setAvailableReps([]); setRawRows(null); }}
                  className="text-xs text-gray-400 underline hover:text-gray-600">{t.settings_cancel}</button>
              </div>
            )}

            {/* Preview */}
            {importPreview && (
              <div className="space-y-4">
                <div className="bg-green-50 border border-green-200 rounded-xl p-5">
                  <p className="text-green-700 font-bold">{t.import_success}</p>
                  <p className="text-green-600 text-sm mt-1">{importPreview.globalStats.totalPDV} {t.import_found_for} {settings.prenom} {settings.nom} — {importPreview.label}</p>
                  <p className="text-gray-400 text-xs mt-1">Colonne GA's utilisée : <span className="font-mono font-semibold">{importPreview._gasCol}</span></p>
                  {importPreview._allGasCols && importPreview._allGasCols.length > 0 && (
                    <p className="text-gray-400 text-xs mt-0.5">Colonnes GA's trouvées : {importPreview._allGasCols.join(" · ")}</p>
                  )}
                </div>
                <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
                  <h3 className="font-semibold text-gray-800 mb-3">{t.import_preview_title}</h3>
                  <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                    {[
                      { label: t.apercu_kpi_total_pdv,  v: importPreview.globalStats.totalPDV },
                      { label: importPreview.label?.toLowerCase().includes("avril") ? (lang === "fr" ? "ACTIFS AVRIL" : "APRIL ACTIVE") : t.apercu_kpi_actifs, v: importPreview.globalStats.actifsMars },
                      { label: `GA's ${importPreview.label?.toLowerCase().includes("avril") ? (lang === "fr" ? "Avril" : "April") : (lang === "fr" ? "Mars" : "March")}`, v: importPreview.globalStats.totalGAsMars },
                      { label: t.apercu_kpi_portail,     v: importPreview.globalStats.portailActive },
                      { label: t.apercu_kpi_plv,         v: importPreview.globalStats.portailRecharge },
                      { label: t.apercu_portail_30,      v: importPreview.globalStats.portailsPlus30Count },
                      { label: t.portails_eligibles,     v: importPreview.globalStats.portailsPlus35Count },
                      { label: t.apercu_stock_sim,       v: importPreview.globalStats.stockFaibleCount },
                      { label: "Top PDV",                v: importPreview.top50GAs.length },
                    ].map(x => (
                      <div key={x.label} className="bg-gray-50 rounded-lg p-3 text-center">
                        <div className="text-xl font-bold text-gray-900">{x.v}</div>
                        <div className="text-xs text-gray-500 mt-1">{x.label}</div>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="flex gap-3">
                  <button onClick={confirmImport}
                    className="flex-1 bg-blue-600 hover:bg-blue-700 text-white font-semibold py-3 px-6 rounded-lg transition-colors">
                    {t.import_apply}
                  </button>
                  <button onClick={() => { setImportPreview(null); setImportError(null); }}
                    className="px-6 py-3 border border-gray-200 rounded-lg text-gray-600 hover:bg-gray-50 transition-colors">
                    {t.settings_cancel}
                  </button>
                </div>
              </div>
            )}

            {/* Current data info */}
            {importedData && !importPreview && (
              <div className="bg-blue-50 border border-blue-200 rounded-xl p-5">
                <p className="text-blue-800 font-semibold">{t.import_current} : {importedData.label}</p>
                <p className="text-blue-600 text-sm mt-1">{importedData.globalStats.totalPDV} PDV · {importedData.globalStats.totalGAsMars} GA's</p>
                <button onClick={clearImport}
                  className="mt-3 text-sm text-red-600 underline hover:text-red-700">
                  {t.import_clear}
                </button>
              </div>
            )}
          </div>
        )}

        {/* ═══ TOURNÉE COMMERCIALE ══════════════════════════════════════════════════ */}
        {tab === "tournee" && (
          <div className="space-y-4">

            {/* Header + Recherche */}
            <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
              <div className="flex items-start justify-between flex-wrap gap-4">
                <div>
                  <h2 className="text-lg font-bold text-gray-900">{t.tournee_title}</h2>
                  <p className="text-sm text-gray-500 mt-1">
                    {tourneeData.length} PDV · {tourneeByZone.length} {t.tournee_zones} · {t.tournee_sorted}
                  </p>
                </div>
                <div className="flex items-center gap-3 flex-wrap text-xs">
                  {[
                    { dot: "bg-green-400", label: t.tournee_legend_sim },
                    { dot: "bg-orange-400", label: `${t.tournee_legend_recharge} +${RECHARGE_DEMANDEE}€` },
                    { dot: "bg-blue-400", label: t.tournee_legend_portail },
                  ].map(x => (
                    <div key={x.label} className="flex items-center gap-1.5">
                      <span className={`w-2.5 h-2.5 rounded-full ${x.dot} inline-block`} />
                      <span className="text-gray-600">{x.label}</span>
                    </div>
                  ))}
                </div>
              </div>
              <div className="mt-4">
                <input type="search" placeholder={t.tournee_search_placeholder}
                  value={tourneeSearch} onChange={e => setTourneeSearch(e.target.value)}
                  className="border border-gray-200 rounded-lg px-3 py-2 text-sm w-full md:w-80 focus:outline-none focus:ring-2 focus:ring-blue-500" />
              </div>
            </div>

            {/* Vue recherche globale */}
            {tourneeSearch ? (
              <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
                <div className="px-5 py-3 bg-blue-50 border-b border-blue-100 text-sm text-blue-700 font-medium">
                  {filteredTourneeDay.length} {t.tournee_results} « {tourneeSearch} »
                </div>
                <TourneeTable stops={filteredTourneeDay} showZone t={t} />
              </div>
            ) : (
              <>
                {/* Sélecteur de zones */}
                <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                  {tourneeByZone.map((zg, idx) => {
                    const simCount = zg.stops.filter(s => s.priority === 1).length;
                    const isActive = tourneeDay === idx;
                    return (
                      <button key={zg.zone} onClick={() => setTourneeDay(idx)}
                        className={`rounded-xl border-2 p-4 text-left transition-all ${isActive ? "border-blue-600 bg-blue-50 shadow-md" : "border-gray-200 bg-white hover:border-blue-300 hover:bg-blue-50/50"}`}>
                        <div className="text-2xl mb-2">{ZONE_ICONS[zg.zone] ?? "📍"}</div>
                        <div className={`font-bold text-sm ${isActive ? "text-blue-700" : "text-gray-800"}`}>{zg.zone}</div>
                        <div className="flex items-center gap-2 mt-2 flex-wrap">
                          <span className={`text-xs px-2 py-0.5 rounded-full font-semibold ${isActive ? "bg-blue-600 text-white" : "bg-gray-100 text-gray-600"}`}>
                            {zg.stops.length} PDV
                          </span>
                          {simCount > 0 && (
                            <span className="text-xs px-2 py-0.5 rounded-full font-semibold bg-green-100 text-green-700">
                              {simCount} SIM
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Détail zone sélectionnée */}
                {tourneeByZone[tourneeDay] && (
                  <div className="space-y-3">
                    {/* Entête de zone */}
                    <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-4">
                      <div className="flex items-center justify-between flex-wrap gap-3">
                        <div className="flex items-center gap-3">
                          <span className="text-3xl">{ZONE_ICONS[tourneeByZone[tourneeDay].zone] ?? "📍"}</span>
                          <div>
                            <h3 className="font-bold text-gray-900 text-base">{tourneeByZone[tourneeDay].zone}</h3>
                            <p className="text-sm text-gray-500">{tourneeByZone[tourneeDay].stops.length} {t.tournee_pdv_to_visit}</p>
                          </div>
                        </div>
                        <div className="flex gap-3">
                          {[
                            { label: t.tournee_legend_sim,      v: tourneeByZone[tourneeDay].stops.filter(s => s.priority === 1).length, color: "text-green-600",  bg: "bg-green-50",  border: "border-green-200" },
                            { label: `${t.tournee_legend_recharge} +10€`, v: tourneeByZone[tourneeDay].stops.filter(s => s.priority === 2).length, color: "text-orange-600", bg: "bg-orange-50", border: "border-orange-200" },
                            { label: t.tournee_legend_portail,  v: tourneeByZone[tourneeDay].stops.filter(s => s.priority >= 3).length,  color: "text-blue-600",   bg: "bg-blue-50",   border: "border-blue-200" },
                          ].map(x => (
                            <div key={x.label} className={`${x.bg} border ${x.border} rounded-lg px-3 py-2 text-center min-w-[70px]`}>
                              <div className={`text-xl font-black ${x.color}`}>{x.v}</div>
                              <div className={`text-xs ${x.color} font-medium`}>{x.label}</div>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* Villes dans la zone */}
                    {(() => {
                      const stops = tourneeByZone[tourneeDay].stops;
                      const byTown = new Map<string, typeof stops>();
                      for (const s of stops) {
                        if (!byTown.has(s.town)) byTown.set(s.town, []);
                        byTown.get(s.town)!.push(s);
                      }
                      return Array.from(byTown.entries()).map(([town, townStops]) => (
                        <div key={town} className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
                          <div className="px-5 py-3 bg-gray-50 border-b border-gray-100 flex items-center justify-between">
                            <span className="font-semibold text-gray-800 text-sm">📍 {capName(town)}</span>
                            <span className="text-xs text-gray-500">{townStops.length} PDV</span>
                          </div>
                          <TourneeTable stops={townStops} showZone={false} t={t} />
                        </div>
                      ));
                    })()}
                  </div>
                )}
              </>
            )}

            {/* Footer */}
            <div className="bg-gray-50 border border-gray-200 rounded-xl p-4 text-xs text-gray-500 flex items-start gap-3">
              <span className="text-lg">ℹ️</span>
              <span>
                <strong className="text-gray-700">Waze :</strong> {t.tournee_waze_hint}
              </span>
            </div>
          </div>
        )}

        {/* ═══ PLAN DE TOURNÉE ════════════════════════════════════════════════════ */}
        {tab === "plan-tournee" && (() => {
          const MAX_STOPS = 25;
          return (
            <div className="space-y-5">
              {/* Header */}
              <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
                <div className="flex items-start justify-between flex-wrap gap-4">
                  <div>
                    <h2 className="text-lg font-bold text-gray-900">🗺️ {t.tour_title}</h2>
                    <p className="text-sm text-gray-500 mt-1">{t.tour_subtitle}</p>
                  </div>
                  {tourRoute && (
                    <button onClick={() => { setTourRoute(null); setTourError(null); }}
                      className="px-4 py-2 rounded-lg border border-gray-200 text-sm text-gray-600 hover:bg-gray-50 transition-colors">
                      🔄 {t.tour_reset}
                    </button>
                  )}
                </div>
              </div>

              {/* Config panel */}
              {!tourRoute && (
                <>
                  {/* Start / End / Coords file */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
                      <label className="block text-xs font-semibold text-gray-600 mb-2">🚩 {t.tour_start_label}</label>
                      <div className="flex gap-2">
                        <input type="text" value={tourStart} onChange={e => { setTourStart(e.target.value); setTourGpsCoords(null); }}
                          placeholder={t.tour_start_ph}
                          className="flex-1 border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400" />
                        <button
                          onClick={handleGeolocate}
                          disabled={tourGeolocating}
                          title={t.tour_geolocate_btn}
                          className="px-3 py-2 bg-blue-50 hover:bg-blue-100 disabled:opacity-50 disabled:cursor-not-allowed border border-blue-200 rounded-lg text-blue-700 text-sm font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap">
                          {tourGeolocating
                            ? <><span className="animate-spin text-base">⏳</span> {t.tour_geolocating}</>
                            : <>📍 {t.tour_geolocate_btn}</>
                          }
                        </button>
                      </div>
                      {tourGpsCoords && (
                        <div className="mt-2 flex items-center gap-2">
                          <span className="text-xs bg-green-50 border border-green-200 text-green-700 px-2 py-1 rounded-lg font-medium">
                            🛰 GPS verrouillé — {tourGpsCoords.lat.toFixed(5)}, {tourGpsCoords.lng.toFixed(5)}
                          </span>
                          <button onClick={() => { setTourGpsCoords(null); }}
                            className="text-xs text-red-400 underline hover:text-red-600">effacer</button>
                        </div>
                      )}
                    </div>
                    <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
                      <label className="block text-xs font-semibold text-gray-600 mb-2">🏁 {t.tour_end_label}</label>
                      <input type="text" value={tourEnd} onChange={e => setTourEnd(e.target.value)}
                        placeholder={t.tour_end_ph}
                        className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400" />
                    </div>
                    <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
                      <label className="block text-xs font-semibold text-gray-600 mb-2">📡 {t.tour_coords_title}</label>
                      <p className="text-xs text-gray-400 mb-3">{t.tour_coords_desc}</p>
                      {tourCoordsLabel ? (
                        <div className="flex items-center gap-2">
                          <span className="text-xs text-green-700 font-medium bg-green-50 border border-green-200 px-2 py-1 rounded-lg">{tourCoordsLabel}</span>
                          <button onClick={() => { setTourCoordsMap(new Map()); setTourCoordsLabel(null); }}
                            className="text-xs text-red-500 underline">{t.tour_coords_clear}</button>
                        </div>
                      ) : (
                        <button onClick={() => tourCoordsFileRef.current?.click()}
                          className="w-full px-3 py-2 border border-dashed border-gray-300 rounded-lg text-xs text-gray-500 hover:border-blue-400 hover:text-blue-600 transition-colors text-center">
                          📂 {t.tour_coords_btn}
                        </button>
                      )}
                      <input ref={tourCoordsFileRef} type="file" accept=".xlsx,.xls,.csv"
                        className="hidden" onChange={e => { const f = e.target.files?.[0]; if (f) handleCoordsFile(f); }} />
                    </div>
                  </div>

                  {/* ── Alert: old cached data missing allPdv ──────────────── */}
                  {(!refData.allPdv || refData.allPdv.length === 0) && (
                    <div className="bg-amber-50 border border-amber-300 rounded-xl px-5 py-3 flex items-start gap-3">
                      <span className="text-xl mt-0.5">⚠️</span>
                      <div>
                        <p className="font-bold text-amber-800 text-sm">{lang === "fr" ? "Données incomplètes" : "Incomplete data"}</p>
                        <p className="text-xs text-amber-700 mt-0.5">
                          {lang === "fr"
                            ? "Re-importez votre fichier Excel pour voir TOUS les PDV de la ville dans le plan de tournée."
                            : "Re-import your Excel file to see ALL POS of a city in the tour plan."}
                        </p>
                      </div>
                    </div>
                  )}

                  {/* ── City selector (tag-input style) ───────────────────── */}
                  <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
                    <div className="px-5 py-4 border-b border-gray-100">
                      <div className="flex items-center justify-between flex-wrap gap-2 mb-3">
                        <h3 className="font-bold text-gray-900">🏙️ {t.tour_city_panel_title}</h3>
                        <div className="flex items-center gap-3">
                          <p className={`text-sm font-semibold ${tourSelected.size >= MAX_STOPS ? "text-red-600" : "text-blue-700"}`}>
                            {t.tour_selected(tourSelected.size)} / {MAX_STOPS}
                            {tourSelected.size >= MAX_STOPS && <span className="ml-1">⚠️</span>}
                          </p>
                          {(tourActiveCities.size > 0 || tourSelected.size > 0) && (
                            <button onClick={() => { setTourActiveCities(new Set()); setTourSelected(new Set()); setTourCityInput(""); setTourSearch(""); }}
                              className="text-xs text-red-500 hover:text-red-700 underline">
                              {t.tour_deselect_all}
                            </button>
                          )}
                        </div>
                      </div>

                      {/* ── City search input — ALWAYS at top ─────────────────── */}
                      {tourSelected.size < MAX_STOPS && (() => {
                        const q = tourCityInput.toLowerCase();
                        const suggestions = tourCities.filter(c =>
                          !tourActiveCities.has(c.town) &&
                          (q === "" || c.displayName.toLowerCase().includes(q))
                        );
                        return (
                          <div className="relative mb-3">
                            <div className="relative">
                              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400">🔍</span>
                              <input type="text"
                                placeholder={t.tour_city_search_ph}
                                value={tourCityInput}
                                onChange={e => setTourCityInput(e.target.value)}
                                className="w-full border-2 border-blue-200 rounded-xl pl-9 pr-9 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-400 bg-blue-50/30" />
                              {tourCityInput && (
                                <button onClick={() => setTourCityInput("")}
                                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-700">✕</button>
                              )}
                            </div>
                            {tourCityInput && suggestions.length > 0 && (
                              <div className="absolute top-full left-0 right-0 z-30 mt-1 bg-white border border-gray-200 rounded-xl shadow-lg max-h-60 overflow-y-auto">
                                {suggestions.slice(0, 12).map(c => {
                                  const slotsLeft = MAX_STOPS - tourSelected.size;
                                  const willAdd = Math.min(c.count - c.selectedCount, slotsLeft);
                                  return (
                                    <button key={c.town}
                                      onMouseDown={e => { e.preventDefault(); addTourCity(c.town); setTourCityInput(""); }}
                                      className="w-full flex items-center justify-between px-4 py-2.5 hover:bg-blue-50 text-sm text-left transition-colors border-b border-gray-50 last:border-0">
                                      <span className="font-semibold text-gray-900">📍 {c.displayName}</span>
                                      <span className="flex items-center gap-2">
                                        <span className="text-xs text-gray-500">{c.count} PDV</span>
                                        <span className="bg-blue-100 text-blue-700 text-xs font-bold px-2 py-0.5 rounded-full">
                                          {t.tour_city_add_btn(willAdd)}
                                        </span>
                                      </span>
                                    </button>
                                  );
                                })}
                              </div>
                            )}
                            {/* Compact scrollable pill list when no query */}
                            {!tourCityInput && suggestions.length > 0 && (
                              <div className="mt-2 max-h-28 overflow-y-auto flex flex-wrap gap-1.5 p-1">
                                {suggestions.map(c => {
                                  const slotsLeft = MAX_STOPS - tourSelected.size;
                                  const willAdd = Math.min(c.count, slotsLeft);
                                  if (willAdd === 0) return null;
                                  return (
                                    <button key={c.town}
                                      onClick={() => addTourCity(c.town)}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold border bg-gray-50 border-gray-200 text-gray-700 hover:bg-blue-50 hover:border-blue-300 hover:text-blue-800 transition-all cursor-pointer whitespace-nowrap">
                                      {c.displayName}
                                      <span className="bg-gray-200 text-gray-600 px-1 py-0.5 rounded-full text-xs font-bold">{c.count}</span>
                                    </button>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      })()}

                      {/* Selected city tags with select-all/deselect-all controls */}
                      {tourActiveCities.size > 0 && (
                        <div className="flex flex-wrap gap-2">
                          {Array.from(tourActiveCities).map(town => {
                            const cityInfo = tourCities.find(c => c.town === town);
                            const selCount = cityInfo?.selectedCount ?? 0;
                            const total = cityInfo?.count ?? 0;
                            const allSel = selCount === total && total > 0;
                            const noneSel = selCount === 0;
                            return (
                              <span key={town}
                                className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-bold border
                                  ${allSel ? "bg-green-100 border-green-400 text-green-800" : noneSel ? "bg-gray-100 border-gray-300 text-gray-600" : "bg-blue-100 border-blue-400 text-blue-800"}`}>
                                📍 {town.split(" ").map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(" ")}
                                <span className={`px-1 py-0.5 rounded text-xs font-mono ${allSel ? "bg-green-200" : "bg-gray-200 text-gray-600"}`}>
                                  {selCount}/{total}
                                </span>
                                <button onClick={() => selectAllCityPdv(town)} title="Tout cocher"
                                  className="ml-0.5 px-1 py-0.5 rounded bg-green-500 hover:bg-green-600 text-white text-xs leading-none font-bold">✓</button>
                                <button onClick={() => deselectAllCityPdv(town)} title="Tout décocher"
                                  className="px-1 py-0.5 rounded bg-gray-400 hover:bg-gray-500 text-white text-xs leading-none font-bold">✗</button>
                                <button onClick={() => removeTourCity(town)} title="Retirer la ville"
                                  className="hover:text-red-600 font-black text-sm leading-none px-0.5">×</button>
                              </span>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {/* ── PDV table — filtered by active cities ─────────────── */}
                    {tourActiveCities.size > 0 && (
                      <>
                        <div className="px-5 py-3 border-b border-gray-100 flex items-center gap-2 bg-gray-50">
                          <span className="text-xs text-gray-500 font-medium">{filteredTourPdv.length} PDV •</span>
                          <input type="search" placeholder={t.tour_search_ph}
                            value={tourSearch} onChange={e => setTourSearch(e.target.value)}
                            className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm flex-1 focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white" />
                          {tourSearch && (
                            <button onClick={() => setTourSearch("")} className="text-xs text-gray-400 hover:text-gray-700 px-2">✕</button>
                          )}
                        </div>
                        {/* PDV grouped by city */}
                        <div className="max-h-[32rem] overflow-y-auto">
                          {Array.from(tourActiveCities).map(townKey => {
                            const cityPdv = filteredTourPdv.filter(s => s.town.toLowerCase() === townKey);
                            if (cityPdv.length === 0) return null;
                            const selCount = cityPdv.filter(s => tourSelected.has(s.code)).length;
                            const total = cityPdv.length;
                            return (
                              <div key={townKey} className="border-b border-gray-100 last:border-0">
                                {/* City header row */}
                                <div className="px-4 py-2 bg-blue-50 border-b border-blue-100 flex items-center justify-between">
                                  <span className="text-sm font-bold text-blue-900">📍 {capName(townKey)} — <span className="font-normal text-blue-700">{selCount}/{total} cochés</span></span>
                                  <div className="flex gap-2">
                                    <button onClick={() => selectAllCityPdv(townKey)}
                                      className="text-xs px-2 py-0.5 rounded bg-green-500 hover:bg-green-600 text-white font-semibold">✓ Tout</button>
                                    <button onClick={() => deselectAllCityPdv(townKey)}
                                      className="text-xs px-2 py-0.5 rounded bg-gray-400 hover:bg-gray-500 text-white font-semibold">✗ Aucun</button>
                                  </div>
                                </div>
                                <table className="w-full text-sm">
                                  <thead className="bg-gray-50 border-b border-gray-100">
                                    <tr>
                                      <th className="px-4 py-2 w-10 text-center text-gray-500 font-medium text-xs">✓</th>
                                      <th className="px-4 py-2 text-left text-gray-500 font-medium text-xs">{t.tour_pdv_col}</th>
                                      <th className="px-4 py-2 text-left text-gray-500 font-medium text-xs">{t.tour_priority_col}</th>
                                      <th className="px-4 py-2 text-right text-gray-500 font-medium text-xs">Portail €</th>
                                      <th className="px-4 py-2 text-right text-gray-500 font-medium text-xs">GA's {monthShort}</th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {cityPdv.map((stop, i) => {
                                      const isChecked = tourSelected.has(stop.code);
                                      const disabled = !isChecked && tourSelected.size >= MAX_STOPS;
                                      return (
                                        <tr key={stop.code}
                                          className={`border-b border-gray-50 transition-colors cursor-pointer ${isChecked ? "bg-blue-50" : disabled ? "opacity-40" : i % 2 === 0 ? "bg-white hover:bg-blue-50/40" : "bg-gray-50/30 hover:bg-blue-50/40"}`}
                                          onClick={() => {
                                            if (disabled) return;
                                            setTourSelected(prev => {
                                              const next = new Set(prev);
                                              if (next.has(stop.code)) next.delete(stop.code);
                                              else if (next.size < MAX_STOPS) next.add(stop.code);
                                              return next;
                                            });
                                          }}>
                                          <td className="px-4 py-2.5 text-center">
                                            <input type="checkbox" readOnly checked={isChecked} disabled={disabled} className="w-4 h-4 accent-blue-600 cursor-pointer" />
                                          </td>
                                          <td className="px-4 py-2.5">
                                            <div className="font-semibold text-gray-900 text-sm">{stop.name.toLowerCase().replace(/\b\w/g, c => c.toUpperCase())}</div>
                                            <div className="text-xs text-gray-400">{stop.code}</div>
                                          </td>
                                          <td className="px-4 py-2.5">
                                            <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold ${stop.priorityColor}`}>{stop.priorityLabel}</span>
                                          </td>
                                          <td className="px-4 py-2.5 text-right">
                                            <span className={`font-bold text-sm ${stop.portail >= 35 ? "text-green-600" : stop.portail >= 25 ? "text-orange-500" : "text-gray-500"}`}>
                                              {stop.portail > 0 ? stop.portail.toLocaleString("fr-FR", { minimumFractionDigits: 2 }) + " €" : "—"}
                                            </span>
                                          </td>
                                          <td className="px-4 py-2.5 text-right">
                                            <span className={`font-bold ${stop.gasMars >= 20 ? "text-green-600" : stop.gasMars >= 10 ? "text-blue-600" : stop.gasMars > 0 ? "text-gray-700" : "text-red-400"}`}>{stop.gasMars}</span>
                                          </td>
                                        </tr>
                                      );
                                    })}
                                  </tbody>
                                </table>
                              </div>
                            );
                          })}
                        </div>
                        {tourSelected.size >= MAX_STOPS && (
                          <div className="px-5 py-3 bg-amber-50 border-t border-amber-200 text-xs text-amber-700 font-medium">⚠️ {t.tour_max_warn}</div>
                        )}
                      </>
                    )}
                  </div>

                  {/* ── Suggest more cities when < 25 & cities already selected ── */}
                  {tourActiveCities.size > 0 && tourSelected.size > 0 && tourSelected.size < MAX_STOPS && (() => {
                    const slotsLeft = MAX_STOPS - tourSelected.size;
                    const suggestions = tourCities.filter(c => !tourActiveCities.has(c.town));
                    if (suggestions.length === 0) return null;
                    return (
                      <div className="bg-blue-50 border border-blue-200 rounded-xl overflow-hidden">
                        <div className="px-5 py-4 border-b border-blue-200">
                          <h3 className="font-bold text-blue-900 text-sm">➕ {t.tour_city_add_title}</h3>
                          <p className="text-xs text-blue-700 mt-1">{t.tour_city_add_hint(tourSelected.size)}</p>
                        </div>
                        <div className="p-4 flex flex-wrap gap-2">
                          {suggestions.map(c => {
                            const willAdd = Math.min(c.count, slotsLeft);
                            if (willAdd === 0) return null;
                            return (
                              <button key={c.town}
                                onClick={() => addTourCity(c.town)}
                                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-blue-300 bg-white hover:bg-blue-100 text-sm font-semibold text-blue-800 transition-colors shadow-sm">
                                📍 {c.displayName}
                                <span className="bg-blue-100 border border-blue-200 text-blue-700 text-xs font-bold px-2 py-0.5 rounded-full">
                                  {t.tour_city_add_btn(willAdd)}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })()}

                  {/* Error */}
                  {tourError && (
                    <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-sm text-red-700">{tourError}</div>
                  )}

                  {/* Geocoding info */}
                  <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 text-xs text-blue-700 flex items-start gap-2">
                    <span>ℹ️</span>
                    <span>{t.tour_geocoding_info}</span>
                  </div>

                  {/* Optimize button */}
                  <div className="flex justify-center">
                    <button onClick={handleOptimize} disabled={tourGeocoding || tourSelected.size === 0}
                      className="px-8 py-3 bg-blue-600 hover:bg-blue-700 disabled:bg-gray-300 disabled:cursor-not-allowed text-white font-bold rounded-xl shadow-sm transition-colors text-sm flex items-center gap-2">
                      {tourGeocoding ? (
                        <><span className="animate-spin">⏳</span> {t.tour_geocoding}</>
                      ) : (
                        <>🗺️ {t.tour_optimize} ({tourSelected.size} PDV)</>
                      )}
                    </button>
                  </div>
                </>
              )}

              {/* Optimized route result */}
              {tourRoute && (
                <div className="space-y-4">
                  {/* Summary */}
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                    <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-4 text-center">
                      <div className="text-2xl font-black text-blue-600">{tourRoute.length}</div>
                      <div className="text-xs text-gray-500 mt-1">PDV</div>
                    </div>
                    <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-4 text-center">
                      <div className="text-2xl font-black text-green-600">{tourTotalDist} {t.tour_km}</div>
                      <div className="text-xs text-gray-500 mt-1">{t.tour_total_dist}</div>
                    </div>
                    <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-4 text-center">
                      <div className="text-2xl font-black text-purple-600">{Math.floor(tourTotalTime / 60)}h{String(tourTotalTime % 60).padStart(2, "0")}</div>
                      <div className="text-xs text-gray-500 mt-1">{t.tour_total_time}</div>
                    </div>
                    <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-4 text-center">
                      <div className="text-xs text-gray-500 mb-2">{t.tour_stop_start} : <strong>{tourStart}</strong></div>
                      <div className="text-xs text-gray-500">{t.tour_stop_end} : <strong>{tourEnd}</strong></div>
                    </div>
                  </div>

                  {/* Route table */}
                  <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
                    <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between flex-wrap gap-3">
                      <h3 className="font-bold text-gray-900">🗺️ {t.tour_route_title}</h3>
                      <a href={`https://www.waze.com/ul?navigate=yes&${tourRoute.map(s => `q=${encodeURIComponent(s.name + " " + s.town)}`).join("&")}`}
                        target="_blank" rel="noopener noreferrer"
                        className="inline-flex items-center gap-2 bg-[#33CCFF] hover:bg-[#00AADD] text-white text-xs font-bold px-4 py-2 rounded-lg transition-colors shadow-sm">
                        <WazeIcon /> {t.tour_waze_full_route}
                      </a>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="bg-gray-50 border-b border-gray-100">
                            <th className="px-3 py-3 text-left font-semibold text-gray-600 w-8">#</th>
                            <th className="px-3 py-3 text-left font-semibold text-gray-600">{t.tour_pdv_col}</th>
                            <th className="px-3 py-3 text-left font-semibold text-gray-600">{t.col_ville}</th>
                            <th className="px-3 py-3 text-left font-semibold text-gray-600">{t.tour_priority_col}</th>
                            <th className="px-3 py-3 text-right font-semibold text-gray-600">{t.col_dispo}</th>
                            <th className="px-3 py-3 text-right font-semibold text-gray-600">GA's {monthShort}</th>
                            <th className="px-3 py-3 text-center font-semibold text-gray-600">Waze</th>
                          </tr>
                        </thead>
                        <tbody>
                          {/* Start row */}
                          <tr className="border-b border-gray-100 bg-blue-50">
                            <td className="px-3 py-2.5 text-center">🚩</td>
                            <td colSpan={5} className="px-3 py-2.5 font-bold text-blue-700">{t.tour_stop_start} — {tourStart}</td>
                            <td />
                          </tr>
                          {(() => {
                            let cumulMin = 0;
                            return tourRoute.map((stop, i) => {
                              const legMin = stop.timeFromPrev ?? 0;
                              const legKm = stop.distFromPrev;
                              cumulMin += legMin;
                              const cumulH = Math.floor(cumulMin / 60);
                              const cumulM = cumulMin % 60;
                              const isLast = i === tourRoute.length - 1;
                              return (
                                <tr key={stop.code}
                                  className={`border-b border-gray-50 hover:bg-blue-50 transition-colors ${i % 2 === 0 ? "bg-white" : "bg-gray-50/40"}`}>
                                  <td className="px-3 py-2.5 text-gray-400 font-mono text-xs font-bold">{i + 1}</td>
                                  <td className="px-3 py-2.5">
                                    <div className="font-semibold text-gray-900 leading-tight">{stop.name.toLowerCase().replace(/\b\w/g, c => c.toUpperCase())}</div>
                                    <div className="text-xs text-gray-400 mt-0.5">{stop.code}</div>
                                    {/* Distance depuis l'étape précédente (ou le départ) */}
                                    <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                                      {legKm !== null && (
                                        <span className="inline-flex items-center gap-0.5 text-xs font-mono text-gray-500 bg-gray-100 px-1.5 py-0.5 rounded">
                                          {i === 0 ? "🚩→" : "↩"} {legKm} {t.tour_km}
                                        </span>
                                      )}
                                      {legMin > 0 && (
                                        <span className={`inline-flex items-center gap-0.5 text-xs font-bold px-1.5 py-0.5 rounded ${legMin > 45 ? "bg-orange-100 text-orange-700" : legMin > 20 ? "bg-yellow-100 text-yellow-700" : "bg-green-100 text-green-700"}`}>
                                          ⏱ {legMin} {t.tour_min}
                                        </span>
                                      )}
                                      <span className="inline-flex items-center gap-0.5 text-xs font-bold text-purple-700 bg-purple-50 px-1.5 py-0.5 rounded">
                                        🕐 {cumulH > 0 ? `${cumulH}h${String(cumulM).padStart(2,"0")}` : `${cumulM} min`}
                                      </span>
                                    </div>
                                    {/* Dernier PDV : distance vers l'arrivée */}
                                    {isLast && stop.distToEnd !== null && (
                                      <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                                        <span className="inline-flex items-center gap-0.5 text-xs font-mono text-green-600 bg-green-50 px-1.5 py-0.5 rounded font-semibold">
                                          →🏁 {stop.distToEnd} {t.tour_km}
                                        </span>
                                        {(stop.timeToEnd ?? 0) > 0 && (
                                          <span className="inline-flex items-center gap-0.5 text-xs font-bold text-green-700 bg-green-50 px-1.5 py-0.5 rounded">
                                            ⏱ {stop.timeToEnd} {t.tour_min}
                                          </span>
                                        )}
                                      </div>
                                    )}
                                  </td>
                                  <td className="px-3 py-2.5 text-gray-600 font-medium text-xs">{capName(stop.town)}</td>
                                  <td className="px-3 py-2.5">
                                    <span className={`inline-flex items-center px-1.5 py-0.5 rounded-full text-xs font-semibold ${stop.priorityColor}`}>{stop.priorityLabel}</span>
                                  </td>
                                  <td className="px-3 py-2.5 text-right">
                                    <span className={`font-bold text-xs ${stop.portail >= 35 ? "text-green-600" : stop.portail >= 25 ? "text-orange-500" : "text-gray-500"}`}>
                                      {stop.portail > 0 ? stop.portail.toLocaleString("fr-FR", { minimumFractionDigits: 2 }) + " €" : "—"}
                                    </span>
                                  </td>
                                  <td className="px-3 py-2.5 text-right">
                                    <span className={`font-bold text-xs ${stop.gasMars >= 20 ? "text-green-600" : stop.gasMars >= 10 ? "text-blue-600" : stop.gasMars > 0 ? "text-gray-700" : "text-gray-400"}`}>
                                      {stop.gasMars > 0 ? stop.gasMars : <span className="text-gray-300">—</span>}
                                    </span>
                                  </td>
                                  <td className="px-3 py-2.5 text-center">
                                    <a href={stop.wazeUrl} target="_blank" rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1 bg-[#33CCFF] hover:bg-[#00AADD] text-white text-xs font-bold px-2.5 py-1.5 rounded-lg transition-colors shadow-sm">
                                      <WazeIcon />{t.tour_waze_btn}
                                    </a>
                                  </td>
                                </tr>
                              );
                            });
                          })()}
                          {/* End row */}
                          <tr className="bg-green-50">
                            <td className="px-3 py-2.5 text-center">🏁</td>
                            <td colSpan={5} className="px-3 py-2.5 font-bold text-green-700">{t.tour_stop_end} — {tourEnd}</td>
                            <td />
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}
            </div>
          );
        })()}

        {/* ═══ PORTAILS > 30€ ════════════════════════════════════════════════════ */}
        {tab === "portails" && (
          <div className="space-y-4">
            <div className="flex items-center justify-between flex-wrap gap-3">
              <div>
                <h2 className="text-lg font-semibold text-gray-900">{t.portails_title}</h2>
                <p className="text-sm text-gray-500">
                  {refData.portailsPlus30.length} PDV ·{" "}
                  <span className="text-green-600 font-medium">{portailEligibles35} {t.portails_eligibles} (≥ {PORTAIL_MIN_SIM}€)</span> ·{" "}
                  <span className="text-yellow-600 font-medium">{portailProche35} {t.portails_proche}+{RECHARGE_DEMANDEE}€</span>
                </p>
              </div>
              <input type="search" placeholder={t.search_placeholder} value={portailSearch} onChange={e => setPortailSearch(e.target.value)}
                className="border border-gray-200 rounded-lg px-3 py-2 text-sm w-56 focus:outline-none focus:ring-2 focus:ring-blue-500" />
            </div>
            <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-gray-50 border-b border-gray-100">
                      {[
                        "#", t.col_pdv, t.col_ville, t.col_dispo, "GA's Mars", t.col_sim_elig, t.col_statut
                      ].map((h, hi) => (
                        <th key={hi} className={`px-4 py-3 font-semibold text-gray-600 ${hi === 0 ? "text-left" : hi === 3 || hi === 4 ? "text-right" : hi === 5 || hi === 6 ? "text-center" : "text-left"}`}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {filteredPortails.map((r, i) => (
                      <tr key={r.code} className={`border-b border-gray-50 hover:bg-blue-50 transition-colors ${i % 2 === 0 ? "bg-white" : "bg-gray-50/40"}`}>
                        <td className="px-4 py-2.5 text-gray-400 font-mono text-xs">{i+1}</td>
                        <td className="px-4 py-2.5">
                          <div className="font-medium text-gray-900 capitalize">{r.name}</div>
                          <div className="text-xs text-gray-400">{r.code}</div>
                        </td>
                        <td className="px-4 py-2.5 text-gray-600">{capName(r.town)}</td>
                        <td className="px-4 py-2.5 text-right">
                          <span className={`font-bold ${r.portail >= 200 ? "text-red-600" : r.portail >= 100 ? "text-orange-600" : r.portail >= PORTAIL_MIN_SIM ? "text-green-600" : "text-yellow-600"}`}>
                            {formatEur(r.portail)}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <span className={`font-semibold ${r.gasMars >= 10 ? "text-green-600" : r.gasMars >= 5 ? "text-blue-600" : r.gasMars === 0 ? "text-red-500" : "text-gray-600"}`}>{r.gasMars}</span>
                        </td>
                        <td className="px-4 py-2.5 text-center">
                          {r.portail >= PORTAIL_MIN_SIM
                            ? <Badge color="bg-green-100 text-green-700">✓ {t.eligible}</Badge>
                            : r.portail >= PORTAIL_MIN_SIM - RECHARGE_DEMANDEE
                            ? <Badge color="bg-yellow-100 text-yellow-700">+{RECHARGE_DEMANDEE}€</Badge>
                            : <Badge color="bg-gray-100 text-gray-500">{t.non}</Badge>}
                        </td>
                        <td className="px-4 py-2.5 text-center">
                          <Badge color={r.actif === "Actif" ? "bg-green-100 text-green-700" : "bg-red-100 text-red-600"}>{r.actif}</Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {filteredPortails.length === 0 && <div className="text-center py-12 text-gray-400">{t.no_results}</div>}
            </div>
          </div>
        )}

        {/* ═══ TOP 50 GA's ═══════════════════════════════════════════════════════ */}
        {tab === "top50" && (
          <div className="space-y-4">
            <div className="flex items-center justify-between flex-wrap gap-3">
              <div>
                <h2 className="text-lg font-semibold text-gray-900">{t.top50_title(monthShort)}</h2>
                <p className="text-sm text-gray-500">{t.top50_sub(monthShort)}</p>
              </div>
              <input type="search" placeholder={t.search_placeholder} value={top50Search} onChange={e => setTop50Search(e.target.value)}
                className="border border-gray-200 rounded-lg px-3 py-2 text-sm w-56 focus:outline-none focus:ring-2 focus:ring-blue-500" />
            </div>
            <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-gray-50 border-b border-gray-100">
                      {["#", t.col_pdv, t.col_ville, "Déc","Jan","Fév", monthShort,"Total","Portail"].map((h, hi) => (
                        <th key={hi} className={`px-4 py-3 font-semibold text-gray-600 ${hi >= 3 ? "text-right" : "text-left"}`}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {filteredTop50.map((r, i) => {
                      const rank = refData.top50GAs.findIndex(x => x.code === r.code) + 1;
                      return (
                        <tr key={r.code} className={`border-b border-gray-50 hover:bg-blue-50 transition-colors ${i%2===0 ? "bg-white" : "bg-gray-50/40"}`}>
                          <td className="px-4 py-2.5">
                            <span className={`inline-flex items-center justify-center w-6 h-6 rounded-full text-xs font-bold ${rank===1?"bg-yellow-400 text-yellow-900":rank===2?"bg-gray-300 text-gray-700":rank===3?"bg-orange-300 text-orange-800":"bg-gray-100 text-gray-600"}`}>{rank}</span>
                          </td>
                          <td className="px-4 py-2.5">
                            <div className="font-medium text-gray-900 capitalize">{r.name}</div>
                            <div className="text-xs text-gray-400">{r.code}</div>
                          </td>
                          <td className="px-4 py-2.5 text-gray-600">{capName(r.town)}</td>
                          <td className="px-4 py-2.5 text-right text-gray-400">{r.dec}</td>
                          <td className="px-4 py-2.5 text-right text-gray-400">{r.jan}</td>
                          <td className="px-4 py-2.5 text-right text-gray-400">{r.fev}</td>
                          <td className="px-4 py-2.5 text-right"><span className="font-bold text-blue-600">{r.mars}</span></td>
                          <td className="px-4 py-2.5 text-right font-semibold text-gray-700">{r.total}</td>
                          <td className="px-4 py-2.5 text-right">
                            <span className={r.portail >= PORTAIL_MIN_SIM ? "text-green-600 font-semibold" : r.portail > 30 ? "text-orange-600 font-semibold" : "text-gray-500"}>
                              {formatEur(r.portail)}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {filteredTop50.length === 0 && <div className="text-center py-12 text-gray-400">{t.no_results}</div>}
            </div>
          </div>
        )}

        {/* ═══ STOCK SIM < 5 ═════════════════════════════════════════════════════ */}
        {tab === "stock" && (
          <div className="space-y-6">
            {/* Résumé */}
            <div className="grid grid-cols-3 gap-4">
              {[
                { label: t.stock_total_label, count: refData.stockFaible.length, icon: "⚠️", color: "bg-red-50 border-red-200", textColor: "text-red-600", desc: t.stock_total_desc },
                { label: t.stock_sim9_label, count: refData.stockSim9Faible.length, icon: "📦", color: "bg-orange-50 border-orange-200", textColor: "text-orange-600", desc: "SIM Pass 9,99€" },
                { label: t.stock_sim14_label, count: refData.stockSim14Faible.length, icon: "📦", color: "bg-yellow-50 border-yellow-200", textColor: "text-yellow-600", desc: "SIM Pass 14,99€" },
              ].map(x => (
                <div key={x.label} className={`border rounded-xl p-4 text-center ${x.color}`}>
                  <div className="text-2xl mb-1">{x.icon}</div>
                  <div className={`text-3xl font-black ${x.textColor}`}>{x.count}</div>
                  <div className={`text-sm font-semibold ${x.textColor} mt-1`}>{x.label}</div>
                  <div className="text-xs text-gray-500 mt-0.5">{x.desc}</div>
                </div>
              ))}
            </div>

            {/* Section 1 — Stock total < 5 */}
            <div className="space-y-2">
              <div className="flex items-center gap-3">
                <div className="bg-red-100 border border-red-200 rounded-lg px-3 py-1.5 text-sm font-bold text-red-700">⚠️ {t.stock_total_label}</div>
                <span className="text-sm text-gray-500">{refData.stockFaible.length} PDV — {t.stock_total_desc}</span>
              </div>
              <StockTable rows={refData.stockFaible} highlightCol={null} borderColor="border-red-100" headBg="bg-red-50" headText="text-red-700" t={t} />
            </div>

            {/* Section 2 — SIM Pass 9,99€ < 5 */}
            <div className="space-y-2">
              <div className="flex items-center gap-3">
                <div className="bg-orange-100 border border-orange-200 rounded-lg px-3 py-1.5 text-sm font-bold text-orange-700">📦 {t.stock_sim9_label}</div>
                <span className="text-sm text-gray-500">{refData.stockSim9Faible.length} PDV — {t.stock_sim9_desc}</span>
              </div>
              <StockTable rows={refData.stockSim9Faible} highlightCol="sim9" borderColor="border-orange-100" headBg="bg-orange-50" headText="text-orange-700" t={t} />
            </div>

            {/* Section 3 — SIM Pass 14,99€ < 5 */}
            <div className="space-y-2">
              <div className="flex items-center gap-3">
                <div className="bg-yellow-100 border border-yellow-200 rounded-lg px-3 py-1.5 text-sm font-bold text-yellow-700">📦 {t.stock_sim14_label}</div>
                <span className="text-sm text-gray-500">{refData.stockSim14Faible.length} PDV — {t.stock_sim14_desc}</span>
              </div>
              <StockTable rows={refData.stockSim14Faible} highlightCol="sim14" borderColor="border-yellow-100" headBg="bg-yellow-50" headText="text-yellow-700" t={t} />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
