import { useState, useMemo } from "react";
import data from "@/data.json";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  LineChart,
  Line,
  ReferenceLine,
  Legend,
  RadialBarChart,
  RadialBar,
} from "recharts";

// ── Objectifs Avril ──────────────────────────────────────────────────────────
const OBJ = {
  gas:    { target: 850,  weight: 40, label: "GA's",              icon: "📶", color: "#3b82f6" },
  pdv:    { target: 160,  weight: 25, label: "PDV actifs",         icon: "🏪", color: "#10b981" },
  sim:    { target: 50,   weight: 25, label: "SIM Pass vendues",   icon: "📦", color: "#8b5cf6" },
  plv:    { target: 190,  weight: 10, label: "PLV déployés",       icon: "🧩", color: "#f59e0b" },
};

// Seuil portail pour vendre les SIM
const PORTAIL_MIN_SIM = 35;
const RECHARGE_DEMANDEE = 10;

function clamp(v: number) { return Math.min(v, 100); }
function pct(v: number, t: number) { return Math.round((v / t) * 100); }
function formatEur(n: number) {
  return n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " €";
}

function Badge({ children, color }: { children: React.ReactNode; color: string }) {
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold ${color}`}>
      {children}
    </span>
  );
}

function ProgressBar({ value, max, color }: { value: number; max: number; color: string }) {
  const p = clamp(pct(value, max));
  return (
    <div className="bg-gray-100 rounded-full h-2.5 w-full">
      <div
        className="h-2.5 rounded-full transition-all"
        style={{ width: `${p}%`, backgroundColor: color }}
      />
    </div>
  );
}

function KpiCard({
  label, value, sub, color, icon, alert,
}: { label: string; value: string | number; sub?: string; color: string; icon: string; alert?: boolean }) {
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

function ObjectifCard({
  obj, current, note,
}: { obj: typeof OBJ[keyof typeof OBJ]; current: number; note?: string }) {
  const p = clamp(pct(current, obj.target));
  const manque = Math.max(0, obj.target - current);
  return (
    <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <span className="text-2xl">{obj.icon}</span>
          <div>
            <div className="font-semibold text-gray-900 text-sm">{obj.label}</div>
            <div className="text-xs text-gray-400">Poids : {obj.weight}%</div>
          </div>
        </div>
        <div className="text-right">
          <div className="text-2xl font-black" style={{ color: obj.color }}>{p}%</div>
          <div className="text-xs text-gray-400">atteint</div>
        </div>
      </div>
      <ProgressBar value={current} max={obj.target} color={obj.color} />
      <div className="flex justify-between mt-2 text-xs">
        <span className="text-gray-500">
          <span className="font-bold text-gray-800">{current.toLocaleString("fr-FR")}</span> / {obj.target.toLocaleString("fr-FR")}
        </span>
        {manque > 0 ? (
          <span className="text-orange-500 font-medium">−{manque.toLocaleString("fr-FR")} à faire</span>
        ) : (
          <span className="text-green-600 font-bold">Objectif atteint ✓</span>
        )}
      </div>
      {note && <div className="mt-2 text-xs text-gray-400 italic">{note}</div>}
    </div>
  );
}

type Tab = "apercu" | "objectifs" | "plan" | "portails" | "top50" | "stock";

export default function Dashboard() {
  const [tab, setTab] = useState<Tab>("apercu");
  const [portailSearch, setPortailSearch] = useState("");
  const [top50Search, setTop50Search] = useState("");

  const { globalStats, top50GAs, portailsPlus30, stockFaible } = data as typeof data;

  // Métriques actuelles Mars (baseline Avril)
  const current = {
    gas: globalStats.totalGAsMars,            // 3032
    pdv: globalStats.actifsMars,              // 822
    sim: globalStats.totalSimPass999,         // stock proxy — à remplacer par ventes réelles
    plv: globalStats.portailRecharge,         // 369 (portails rechargés = PLV actifs)
  };

  // Score pondéré (plafonné à 100% par objectif)
  const scoreGas = clamp(pct(current.gas, OBJ.gas.target)) * OBJ.gas.weight / 100;
  const scorePdv = clamp(pct(current.pdv, OBJ.pdv.target)) * OBJ.pdv.weight / 100;
  const scoreSim = clamp(pct(current.sim, OBJ.sim.target)) * OBJ.sim.weight / 100;
  const scorePlv = clamp(pct(current.plv, OBJ.plv.target)) * OBJ.plv.weight / 100;
  const scoreTotal = Math.round(scoreGas + scorePdv + scoreSim + scorePlv);

  // Plan d'action — calcul portail
  const allRows = (data as any).portailsPlus30 as typeof portailsPlus30;
  const portailEligibles35 = portailsPlus30.filter((r) => r.portail >= PORTAIL_MIN_SIM).length;
  const portailProche35 = (data as any).portailsPlus30.filter(
    (r: any) => r.portail >= PORTAIL_MIN_SIM - RECHARGE_DEMANDEE && r.portail < PORTAIL_MIN_SIM
  ).length;
  const inactifsAvecPortail = 630; // PDV inactifs avec portail actif

  const evolutionGAs = [
    { mois: "Déc", gas: globalStats.totalGAsDec },
    { mois: "Jan", gas: globalStats.totalGAsJan },
    { mois: "Fév", gas: globalStats.totalGAsFev },
    { mois: "Mars", gas: globalStats.totalGAsMars },
    { mois: "Avr (obj)", gas: OBJ.gas.target },
  ];

  const topGasChart = useMemo(
    () =>
      top50GAs.slice(0, 15).map((r) => ({
        name: r.name.length > 18 ? r.name.slice(0, 16) + "…" : r.name,
        fullName: r.name,
        mars: r.mars,
        fev: r.fev,
      })),
    [top50GAs]
  );

  const filteredPortails = useMemo(
    () =>
      portailsPlus30.filter(
        (r) =>
          r.name.toLowerCase().includes(portailSearch.toLowerCase()) ||
          r.town.toLowerCase().includes(portailSearch.toLowerCase()) ||
          r.rep.toLowerCase().includes(portailSearch.toLowerCase())
      ),
    [portailsPlus30, portailSearch]
  );

  const filteredTop50 = useMemo(
    () =>
      top50GAs.filter(
        (r) =>
          r.name.toLowerCase().includes(top50Search.toLowerCase()) ||
          r.town.toLowerCase().includes(top50Search.toLowerCase()) ||
          r.rep.toLowerCase().includes(top50Search.toLowerCase())
      ),
    [top50GAs, top50Search]
  );

  const deltaMarsVsFev = globalStats.totalGAsMars - globalStats.totalGAsFev;
  const deltaPct = Math.round((deltaMarsVsFev / globalStats.totalGAsFev) * 100);

  const scoreColor =
    scoreTotal >= 80 ? "text-green-600" : scoreTotal >= 60 ? "text-blue-600" : scoreTotal >= 40 ? "text-orange-500" : "text-red-500";
  const scoreBg =
    scoreTotal >= 80 ? "from-green-600 to-green-700" : scoreTotal >= 60 ? "from-blue-600 to-blue-700" : scoreTotal >= 40 ? "from-orange-500 to-orange-600" : "from-red-500 to-red-600";

  const tabs: { id: Tab; label: string; count?: number; highlight?: boolean }[] = [
    { id: "apercu",    label: "Aperçu" },
    { id: "objectifs", label: "Objectifs Avril", highlight: true },
    { id: "plan",      label: "Plan d'action", highlight: true },
    { id: "portails",  label: "Portails > 30€", count: portailsPlus30.length },
    { id: "top50",     label: "Top 50 GA's",    count: 50 },
    { id: "stock",     label: "Stock SIM < 5",  count: stockFaible.length },
  ];

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <div className="bg-white border-b border-gray-200 px-6 py-4">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <div>
            <h1 className="text-xl font-bold text-gray-900">Dashboard Commercial</h1>
            <p className="text-sm text-gray-500 mt-0.5">
              Données Mars 2025 — Objectifs Avril démarrent le 1er avril
            </p>
          </div>
          <div className="flex items-center gap-3">
            <div className={`flex items-center gap-2 bg-gradient-to-r ${scoreBg} text-white px-4 py-2 rounded-lg`}>
              <span className="text-xs font-medium opacity-80">Score Global</span>
              <span className="text-xl font-black">{scoreTotal}/100</span>
            </div>
            <span className="text-xs text-gray-400">Export : 31/03/2025</span>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="bg-white border-b border-gray-200 px-6">
        <div className="max-w-7xl mx-auto flex gap-0 overflow-x-auto">
          {tabs.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`flex items-center gap-1.5 px-4 py-3 text-sm font-medium border-b-2 whitespace-nowrap transition-colors ${
                tab === t.id
                  ? "border-blue-600 text-blue-600"
                  : t.highlight
                  ? "border-transparent text-orange-600 hover:text-orange-700"
                  : "border-transparent text-gray-500 hover:text-gray-700"
              }`}
            >
              {t.highlight && tab !== t.id && <span className="w-1.5 h-1.5 rounded-full bg-orange-400 flex-shrink-0" />}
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

        {/* ── APERÇU ── */}
        {tab === "apercu" && (
          <div className="space-y-6">
            {/* Score banner */}
            <div className={`bg-gradient-to-r ${scoreBg} rounded-xl p-5 text-white`}>
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-white/80 text-sm font-medium">Score pondéré Avril — Performance Mars</p>
                  <p className="text-4xl font-black mt-1">{scoreTotal}<span className="text-2xl text-white/70">/100</span></p>
                  <p className="text-white/80 text-sm mt-2">
                    Basé sur Mars : GA's ({Math.round(scoreGas)}/40 pts) · PDV actifs ({Math.round(scorePdv)}/25 pts) · SIM Pass ({Math.round(scoreSim)}/25 pts) · PLV ({Math.round(scorePlv)}/10 pts)
                  </p>
                </div>
                <div className="text-right hidden md:block">
                  <div className="text-white/60 text-xs mb-1">Tendance GA's vs Fév.</div>
                  <div className="text-3xl font-black">+{deltaPct}%</div>
                  <div className="text-white/70 text-sm">+{deltaMarsVsFev} GA's</div>
                </div>
              </div>
              <div className="mt-4 grid grid-cols-4 gap-3">
                {[
                  { label: "GA's",    pts: Math.round(scoreGas),  max: 40, v: current.gas,  t: OBJ.gas.target },
                  { label: "PDV",     pts: Math.round(scorePdv),  max: 25, v: current.pdv,  t: OBJ.pdv.target },
                  { label: "SIM",     pts: Math.round(scoreSim),  max: 25, v: current.sim,  t: OBJ.sim.target },
                  { label: "PLV",     pts: Math.round(scorePlv),  max: 10, v: current.plv,  t: OBJ.plv.target },
                ].map((x) => (
                  <div key={x.label} className="bg-white/10 rounded-lg p-3">
                    <div className="text-white/70 text-xs">{x.label}</div>
                    <div className="text-white font-bold text-lg">{x.pts}<span className="text-white/50 text-xs">/{x.max}pts</span></div>
                    <div className="bg-white/20 rounded-full h-1.5 mt-1">
                      <div className="bg-white rounded-full h-1.5" style={{ width: `${clamp(pct(x.v, x.t))}%` }} />
                    </div>
                    <div className="text-white/60 text-xs mt-1">{x.v.toLocaleString("fr-FR")} / {x.t}</div>
                  </div>
                ))}
              </div>
            </div>

            {/* KPI Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
              <KpiCard label="Total PDV"       value={globalStats.totalPDV.toLocaleString("fr-FR")} sub="Points de vente"          color="" icon="🏪" />
              <KpiCard label="Actifs Mars"     value={globalStats.actifsMars}        sub={`${Math.round((globalStats.actifsMars / globalStats.totalPDV) * 100)}% du parc`} color="" icon="✅" />
              <KpiCard label="GA's Mars"       value={globalStats.totalGAsMars.toLocaleString("fr-FR")} sub={`+${deltaPct}% vs Février`}   color="" icon="📶" />
              <KpiCard label="Portail Activé"  value={globalStats.portailActive.toLocaleString("fr-FR")} sub="PDV avec portail actif"      color="" icon="🌐" />
              <KpiCard label="Portail Rechargé" value={globalStats.portailRecharge.toLocaleString("fr-FR")} sub="= PLV déployés"              color="" icon="💳" />
              <KpiCard label="QR Code Mars"    value={globalStats.qrCode}            sub="Transactions QR"              color="" icon="📱" />
              <KpiCard label="Portails > 30€"  value={globalStats.portailsPlus30Count} sub="Solde dispo > 30€"           color="" icon="💰" />
              <KpiCard label="SIM 0€ (stock)"  value={globalStats.totalSim0.toLocaleString("fr-FR")} sub="Stock théorique"             color="" icon="📦" />
              <KpiCard label="SIM Pass 9,99€"  value={globalStats.totalSimPass999.toLocaleString("fr-FR")} sub="Stock théorique"             color="" icon="📦" />
              <KpiCard label="Stock SIM < 5"   value={globalStats.stockFaibleCount}  sub="PDV en alerte stock"          color="" icon="⚠️" alert={globalStats.stockFaibleCount > 0} />
            </div>

            {/* Charts */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
                <h2 className="font-semibold text-gray-800 mb-1">Evolution GA's — Déc → Avr (objectif)</h2>
                <p className="text-xs text-gray-400 mb-4">Objectif avril : <span className="font-bold text-blue-600">{OBJ.gas.target}</span></p>
                <ResponsiveContainer width="100%" height={220}>
                  <LineChart data={evolutionGAs}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                    <XAxis dataKey="mois" tick={{ fontSize: 12 }} />
                    <YAxis tick={{ fontSize: 12 }} />
                    <Tooltip />
                    <ReferenceLine y={OBJ.gas.target} stroke="#3b82f6" strokeDasharray="4 4" label={{ value: "Obj. Avril", fill: "#3b82f6", fontSize: 11 }} />
                    <Line type="monotone" dataKey="gas" stroke="#3b82f6" strokeWidth={2.5} dot={{ fill: "#3b82f6", r: 5 }} name="GA's" />
                  </LineChart>
                </ResponsiveContainer>
              </div>
              <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
                <h2 className="font-semibold text-gray-800 mb-1">Top 15 PDV — GA's Mars vs Février</h2>
                <p className="text-xs text-gray-400 mb-4">Comparaison mensuelle des meilleurs performers</p>
                <ResponsiveContainer width="100%" height={220}>
                  <BarChart data={topGasChart} layout="vertical">
                    <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" horizontal={false} />
                    <XAxis type="number" tick={{ fontSize: 11 }} />
                    <YAxis dataKey="name" type="category" tick={{ fontSize: 10 }} width={100} />
                    <Tooltip formatter={(v, n) => [v, n === "mars" ? "Mars" : "Février"]} labelFormatter={(l) => topGasChart.find((r) => r.name === l)?.fullName ?? l} />
                    <Legend formatter={(v) => (v === "mars" ? "Mars" : "Février")} />
                    <Bar dataKey="fev"  fill="#bfdbfe" radius={[0, 3, 3, 0]} name="fev" />
                    <Bar dataKey="mars" fill="#3b82f6" radius={[0, 3, 3, 0]} name="mars" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        )}

        {/* ── OBJECTIFS AVRIL ── */}
        {tab === "objectifs" && (
          <div className="space-y-6">
            {/* Score global */}
            <div className={`bg-gradient-to-r ${scoreBg} rounded-xl p-6 text-white flex items-center justify-between`}>
              <div>
                <p className="text-white/80 text-sm font-medium">Score de performance pondéré — Base Mars 2025</p>
                <p className="text-6xl font-black mt-1">{scoreTotal}<span className="text-3xl text-white/60">/100</span></p>
                <p className="text-white/70 text-sm mt-2">
                  {scoreTotal >= 80 ? "Excellente performance — objectifs très bien engagés !" :
                   scoreTotal >= 60 ? "Bonne dynamique — des actions ciblées permettront d'atteindre 100/100" :
                   scoreTotal >= 40 ? "Des efforts nécessaires sur plusieurs axes" :
                   "Mobilisation urgente requise sur tous les objectifs"}
                </p>
              </div>
              <div className="hidden md:block">
                <div className="w-32 h-32 rounded-full border-4 border-white/20 flex items-center justify-center bg-white/10">
                  <span className="text-4xl font-black">{scoreTotal}%</span>
                </div>
              </div>
            </div>

            {/* 4 objectifs */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <ObjectifCard
                obj={OBJ.gas}
                current={current.gas}
                note="Nombre de GA's réalisés en mars — objectif pour avril : 850"
              />
              <ObjectifCard
                obj={OBJ.pdv}
                current={current.pdv}
                note="Points de vente ayant fait au moins 1 GA — objectif : 160 PDV actifs en avril"
              />
              <ObjectifCard
                obj={OBJ.sim}
                current={current.sim}
                note="Stock SIM Pass 9,99€ (proxy) — objectif : 50 SIM Pass vendues en avril. Condition : portail ≥ 35€"
              />
              <ObjectifCard
                obj={OBJ.plv}
                current={current.plv}
                note="Portails rechargés = PLV actifs — objectif : 190 PLV déployés en avril"
              />
            </div>

            {/* Détail poids */}
            <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
              <h2 className="font-semibold text-gray-800 mb-4">Décomposition du score (weightage)</h2>
              <div className="space-y-4">
                {[
                  { ...OBJ.gas, pts: Math.round(scoreGas),  v: current.gas },
                  { ...OBJ.pdv, pts: Math.round(scorePdv),  v: current.pdv },
                  { ...OBJ.sim, pts: Math.round(scoreSim),  v: current.sim },
                  { ...OBJ.plv, pts: Math.round(scorePlv),  v: current.plv },
                ].map((o) => (
                  <div key={o.label} className="flex items-center gap-4">
                    <span className="text-xl w-8">{o.icon}</span>
                    <div className="flex-1">
                      <div className="flex justify-between mb-1">
                        <span className="text-sm font-medium text-gray-700">{o.label}</span>
                        <span className="text-sm font-bold" style={{ color: o.color }}>
                          {o.pts}/{o.weight} pts
                        </span>
                      </div>
                      <ProgressBar value={o.v} max={o.target} color={o.color} />
                      <div className="flex justify-between mt-1 text-xs text-gray-400">
                        <span>Actuel : {o.v.toLocaleString("fr-FR")}</span>
                        <span>Objectif : {o.target} (poids {o.weight}%)</span>
                      </div>
                    </div>
                  </div>
                ))}
                <div className="border-t border-gray-100 pt-4 flex items-center justify-between">
                  <span className="font-bold text-gray-800">Score total</span>
                  <span className={`text-2xl font-black ${scoreColor}`}>{scoreTotal}/100</span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ── PLAN D'ACTION ── */}
        {tab === "plan" && (
          <div className="space-y-6">
            <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
              <h2 className="text-lg font-bold text-gray-900">Plan d'action — Atteindre les objectifs Avril</h2>
              <p className="text-sm text-gray-500 mt-1">
                Basé sur les données Mars 2025 · Condition SIM : portail ≥ {PORTAIL_MIN_SIM}€ · Recharge demandée : {RECHARGE_DEMANDEE}€
              </p>
            </div>

            {/* Action 1 — GA's */}
            <div className="bg-white rounded-xl border-l-4 border-blue-500 shadow-sm p-5">
              <div className="flex items-start gap-4">
                <div className="bg-blue-100 rounded-lg p-3 text-2xl flex-shrink-0">📶</div>
                <div className="flex-1">
                  <div className="flex items-center justify-between">
                    <h3 className="font-bold text-gray-900">Objectif GA's — 850 (40% du score)</h3>
                    <Badge color="bg-green-100 text-green-700">
                      {current.gas.toLocaleString("fr-FR")}/{OBJ.gas.target} — {clamp(pct(current.gas, OBJ.gas.target))}%
                    </Badge>
                  </div>
                  <div className="mt-3 space-y-2 text-sm">
                    <div className="flex items-start gap-2">
                      <span className="text-green-500 font-bold flex-shrink-0">✓</span>
                      <span className="text-gray-700"><strong>Maintenir la dynamique</strong> : +22% de croissance Mars vs Fév. Continuer les visites terrain sur les {current.pdv} PDV actifs.</span>
                    </div>
                    <div className="flex items-start gap-2">
                      <span className="text-blue-500 font-bold flex-shrink-0">→</span>
                      <span className="text-gray-700"><strong>Réactiver {inactifsAvecPortail} PDV inactifs</strong> qui ont un portail actif mais n'ont fait aucun GA en mars. Même 1 GA par PDV = +630 GA's potentiels.</span>
                    </div>
                    <div className="flex items-start gap-2">
                      <span className="text-blue-500 font-bold flex-shrink-0">→</span>
                      <span className="text-gray-700"><strong>Top 50 PDV</strong> : concentrer les visites sur les meilleurs performers pour maximiser le volume. Voir onglet "Top 50 GA's".</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Action 2 — PDV actifs */}
            <div className="bg-white rounded-xl border-l-4 border-green-500 shadow-sm p-5">
              <div className="flex items-start gap-4">
                <div className="bg-green-100 rounded-lg p-3 text-2xl flex-shrink-0">🏪</div>
                <div className="flex-1">
                  <div className="flex items-center justify-between">
                    <h3 className="font-bold text-gray-900">Objectif PDV actifs — 160 (25% du score)</h3>
                    <Badge color="bg-green-100 text-green-700">
                      {current.pdv}/{OBJ.pdv.target} — {clamp(pct(current.pdv, OBJ.pdv.target))}%
                    </Badge>
                  </div>
                  <div className="mt-3 space-y-2 text-sm">
                    <div className="flex items-start gap-2">
                      <span className="text-green-500 font-bold flex-shrink-0">✓</span>
                      <span className="text-gray-700"><strong>Objectif déjà dépassé</strong> : {current.pdv} PDV actifs en mars vs objectif 160. Score plein (25/25 pts).</span>
                    </div>
                    <div className="flex items-start gap-2">
                      <span className="text-blue-500 font-bold flex-shrink-0">→</span>
                      <span className="text-gray-700"><strong>Maintenir les actifs</strong> : S'assurer que les PDV actifs de mars continuent en avril. Préserver la base de {current.pdv} PDV.</span>
                    </div>
                    <div className="flex items-start gap-2">
                      <span className="text-blue-500 font-bold flex-shrink-0">→</span>
                      <span className="text-gray-700"><strong>Portail rechargé</strong> : {globalStats.portailActive} PDV ont le portail actif — seuls {current.pdv} ont été actifs. Stimuler les {globalStats.portailActive - current.pdv} PDV avec portail mais sans GA.</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Action 3 — SIM Pass */}
            <div className="bg-white rounded-xl border-l-4 border-purple-500 shadow-sm p-5">
              <div className="flex items-start gap-4">
                <div className="bg-purple-100 rounded-lg p-3 text-2xl flex-shrink-0">📦</div>
                <div className="flex-1">
                  <div className="flex items-center justify-between">
                    <h3 className="font-bold text-gray-900">Objectif SIM Pass vendues — 50 (25% du score)</h3>
                    <Badge color="bg-orange-100 text-orange-700">
                      Objectif : 50 SIM Pass
                    </Badge>
                  </div>
                  <div className="mt-3 space-y-2 text-sm">
                    <div className="flex items-start gap-2">
                      <span className="text-orange-500 font-bold flex-shrink-0">!</span>
                      <span className="text-gray-700">
                        <strong>Condition portail ≥ {PORTAIL_MIN_SIM}€</strong> pour vendre des SIM Pass. Actuellement :
                      </span>
                    </div>
                    <div className="ml-6 grid grid-cols-1 md:grid-cols-3 gap-3">
                      <div className="bg-green-50 border border-green-200 rounded-lg p-3">
                        <div className="text-green-700 font-bold text-xl">{portailEligibles35}</div>
                        <div className="text-green-700 text-xs font-medium">PDV éligibles aujourd'hui</div>
                        <div className="text-green-600 text-xs mt-1">Portail ≥ {PORTAIL_MIN_SIM}€ ✓</div>
                      </div>
                      <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-3">
                        <div className="text-yellow-700 font-bold text-xl">{portailProche35}</div>
                        <div className="text-yellow-700 text-xs font-medium">PDV à +{RECHARGE_DEMANDEE}€ de recharge</div>
                        <div className="text-yellow-600 text-xs mt-1">Portail entre {PORTAIL_MIN_SIM - RECHARGE_DEMANDEE}€ et {PORTAIL_MIN_SIM}€</div>
                      </div>
                      <div className="bg-blue-50 border border-blue-200 rounded-lg p-3">
                        <div className="text-blue-700 font-bold text-xl">{portailEligibles35 + portailProche35}</div>
                        <div className="text-blue-700 text-xs font-medium">PDV total mobilisables</div>
                        <div className="text-blue-600 text-xs mt-1">En demandant {RECHARGE_DEMANDEE}€ de recharge</div>
                      </div>
                    </div>
                    <div className="flex items-start gap-2">
                      <span className="text-blue-500 font-bold flex-shrink-0">→</span>
                      <span className="text-gray-700">
                        <strong>Stratégie SIM</strong> : Cibler en priorité les {portailEligibles35} PDV avec portail ≥ {PORTAIL_MIN_SIM}€ pour les SIM. Demander {RECHARGE_DEMANDEE}€ aux {portailProche35} PDV proches pour les rendre éligibles. Voir onglet "Portails &gt; 30€".
                      </span>
                    </div>
                    <div className="flex items-start gap-2">
                      <span className="text-blue-500 font-bold flex-shrink-0">→</span>
                      <span className="text-gray-700">
                        <strong>Stock SIM Pass disponible</strong> : {globalStats.totalSimPass999.toLocaleString("fr-FR")} unités SIM Pass 9,99€ en stock théorique — largement suffisant pour l'objectif de 50 ventes.
                      </span>
                    </div>
                    <div className="flex items-start gap-2">
                      <span className="text-red-500 font-bold flex-shrink-0">⚠</span>
                      <span className="text-gray-700">
                        <strong>{globalStats.stockFaibleCount} PDV en rupture imminente</strong> (stock &lt; 5 unités) — réassortir avant les visites. Voir onglet "Stock SIM &lt; 5".
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Action 4 — PLV */}
            <div className="bg-white rounded-xl border-l-4 border-amber-500 shadow-sm p-5">
              <div className="flex items-start gap-4">
                <div className="bg-amber-100 rounded-lg p-3 text-2xl flex-shrink-0">🧩</div>
                <div className="flex-1">
                  <div className="flex items-center justify-between">
                    <h3 className="font-bold text-gray-900">Objectif PLV déployés — 190 (10% du score)</h3>
                    <Badge color="bg-green-100 text-green-700">
                      {current.plv}/{OBJ.plv.target} — {clamp(pct(current.plv, OBJ.plv.target))}%
                    </Badge>
                  </div>
                  <div className="mt-3 space-y-2 text-sm">
                    <div className="flex items-start gap-2">
                      <span className="text-green-500 font-bold flex-shrink-0">✓</span>
                      <span className="text-gray-700">
                        <strong>Objectif déjà atteint</strong> : {current.plv} portails rechargés (= PLV actifs) en mars vs objectif 190. Score plein (10/10 pts).
                      </span>
                    </div>
                    <div className="flex items-start gap-2">
                      <span className="text-blue-500 font-bold flex-shrink-0">→</span>
                      <span className="text-gray-700">
                        <strong>Maintenir les recharges</strong> : S'assurer que les PDV continuent à recharger leurs portails en avril. {globalStats.portailActive - current.plv} PDV ont le portail activé mais n'ont pas rechargé — potentiel additionnel.
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Récapitulatif priorités */}
            <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
              <h3 className="font-bold text-gray-900 mb-4">Priorités de la semaine</h3>
              <div className="space-y-2">
                {[
                  { prio: 1, color: "bg-red-500",    text: `Réassortir les ${globalStats.stockFaibleCount} PDV avec stock SIM < 5 unités avant toute visite commerciale` },
                  { prio: 2, color: "bg-orange-500", text: `Contacter les ${portailEligibles35} PDV avec portail ≥ ${PORTAIL_MIN_SIM}€ pour proposer les SIM Pass (éligibles immédiatement)` },
                  { prio: 3, color: "bg-yellow-500", text: `Demander ${RECHARGE_DEMANDEE}€ de recharge aux ${portailProche35} PDV entre ${PORTAIL_MIN_SIM - RECHARGE_DEMANDEE}€ et ${PORTAIL_MIN_SIM}€ pour les rendre éligibles SIM` },
                  { prio: 4, color: "bg-blue-500",   text: `Relancer les ${inactifsAvecPortail} PDV inactifs qui ont un portail actif — même 1 GA par PDV génère un impact fort sur le score` },
                  { prio: 5, color: "bg-indigo-500", text: `Maintenir la fréquence de visites sur le Top 50 GA's pour préserver la dynamique +22% observée en mars` },
                ].map((a) => (
                  <div key={a.prio} className="flex items-start gap-3">
                    <span className={`${a.color} text-white text-xs font-bold w-6 h-6 rounded-full flex items-center justify-center flex-shrink-0 mt-0.5`}>
                      {a.prio}
                    </span>
                    <span className="text-sm text-gray-700">{a.text}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* ── PORTAILS > 30€ ── */}
        {tab === "portails" && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-semibold text-gray-900">Portails avec solde &gt; 30€</h2>
                <p className="text-sm text-gray-500">{portailsPlus30.length} points de vente — <span className="text-green-600 font-medium">{portailEligibles35} éligibles SIM (≥ {PORTAIL_MIN_SIM}€)</span></p>
              </div>
              <input type="search" placeholder="Rechercher…" value={portailSearch} onChange={(e) => setPortailSearch(e.target.value)}
                className="border border-gray-200 rounded-lg px-3 py-2 text-sm w-56 focus:outline-none focus:ring-2 focus:ring-blue-500" />
            </div>
            <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-gray-50 border-b border-gray-100">
                      <th className="text-left px-4 py-3 font-semibold text-gray-600">#</th>
                      <th className="text-left px-4 py-3 font-semibold text-gray-600">Point de vente</th>
                      <th className="text-left px-4 py-3 font-semibold text-gray-600">Ville</th>
                      <th className="text-left px-4 py-3 font-semibold text-gray-600">Commercial</th>
                      <th className="text-right px-4 py-3 font-semibold text-gray-600">Dispo portail</th>
                      <th className="text-right px-4 py-3 font-semibold text-gray-600">GA's Mars</th>
                      <th className="text-center px-4 py-3 font-semibold text-gray-600">SIM éligible</th>
                      <th className="text-center px-4 py-3 font-semibold text-gray-600">Statut</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredPortails.map((r, i) => (
                      <tr key={r.code} className={`border-b border-gray-50 hover:bg-blue-50 transition-colors ${i % 2 === 0 ? "bg-white" : "bg-gray-50/40"}`}>
                        <td className="px-4 py-2.5 text-gray-400 font-mono text-xs">{i + 1}</td>
                        <td className="px-4 py-2.5">
                          <div className="font-medium text-gray-900 capitalize">{r.name}</div>
                          <div className="text-xs text-gray-400">{r.code}</div>
                        </td>
                        <td className="px-4 py-2.5 text-gray-600 capitalize">{r.town.toLowerCase()}</td>
                        <td className="px-4 py-2.5 text-gray-600 text-xs capitalize">{r.rep.split(" ")[0].toLowerCase()} {r.rep.split(" ")[1]}</td>
                        <td className="px-4 py-2.5 text-right">
                          <span className={`font-bold ${r.portail >= 200 ? "text-red-600" : r.portail >= 100 ? "text-orange-600" : r.portail >= PORTAIL_MIN_SIM ? "text-green-600" : "text-yellow-600"}`}>
                            {formatEur(r.portail)}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <span className={`font-semibold ${r.gasMars >= 10 ? "text-green-600" : r.gasMars >= 5 ? "text-blue-600" : r.gasMars === 0 ? "text-red-500" : "text-gray-600"}`}>
                            {r.gasMars}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-center">
                          {r.portail >= PORTAIL_MIN_SIM ? (
                            <Badge color="bg-green-100 text-green-700">✓ Éligible</Badge>
                          ) : r.portail >= PORTAIL_MIN_SIM - RECHARGE_DEMANDEE ? (
                            <Badge color="bg-yellow-100 text-yellow-700">+{RECHARGE_DEMANDEE}€</Badge>
                          ) : (
                            <Badge color="bg-gray-100 text-gray-500">Non</Badge>
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-center">
                          <Badge color={r.actif === "Actif" ? "bg-green-100 text-green-700" : "bg-red-100 text-red-600"}>{r.actif}</Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {filteredPortails.length === 0 && <div className="text-center py-12 text-gray-400">Aucun résultat</div>}
            </div>
          </div>
        )}

        {/* ── TOP 50 GA's ── */}
        {tab === "top50" && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-semibold text-gray-900">Top 50 points de vente — GA's Mars 2025</h2>
                <p className="text-sm text-gray-500">Classement par nombre de GA's en mars</p>
              </div>
              <input type="search" placeholder="Rechercher…" value={top50Search} onChange={(e) => setTop50Search(e.target.value)}
                className="border border-gray-200 rounded-lg px-3 py-2 text-sm w-56 focus:outline-none focus:ring-2 focus:ring-blue-500" />
            </div>
            <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-gray-50 border-b border-gray-100">
                      <th className="text-left px-4 py-3 font-semibold text-gray-600">#</th>
                      <th className="text-left px-4 py-3 font-semibold text-gray-600">Point de vente</th>
                      <th className="text-left px-4 py-3 font-semibold text-gray-600">Ville</th>
                      <th className="text-left px-4 py-3 font-semibold text-gray-600">Commercial</th>
                      <th className="text-right px-4 py-3 font-semibold text-gray-600">Déc</th>
                      <th className="text-right px-4 py-3 font-semibold text-gray-600">Jan</th>
                      <th className="text-right px-4 py-3 font-semibold text-gray-600">Fév</th>
                      <th className="text-right px-4 py-3 font-semibold text-gray-600">Mars</th>
                      <th className="text-right px-4 py-3 font-semibold text-gray-600">Total M-4</th>
                      <th className="text-right px-4 py-3 font-semibold text-gray-600">Portail</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredTop50.map((r, i) => {
                      const rank = top50GAs.findIndex((x) => x.code === r.code) + 1;
                      return (
                        <tr key={r.code} className={`border-b border-gray-50 hover:bg-blue-50 transition-colors ${i % 2 === 0 ? "bg-white" : "bg-gray-50/40"}`}>
                          <td className="px-4 py-2.5">
                            <span className={`inline-flex items-center justify-center w-6 h-6 rounded-full text-xs font-bold ${rank === 1 ? "bg-yellow-400 text-yellow-900" : rank === 2 ? "bg-gray-300 text-gray-700" : rank === 3 ? "bg-orange-300 text-orange-800" : "bg-gray-100 text-gray-600"}`}>
                              {rank}
                            </span>
                          </td>
                          <td className="px-4 py-2.5">
                            <div className="font-medium text-gray-900 capitalize">{r.name}</div>
                            <div className="text-xs text-gray-400">{r.code}</div>
                          </td>
                          <td className="px-4 py-2.5 text-gray-600 capitalize">{r.town.toLowerCase()}</td>
                          <td className="px-4 py-2.5 text-gray-600 text-xs capitalize">{r.rep.split(" ")[0].toLowerCase()} {r.rep.split(" ")[1]}</td>
                          <td className="px-4 py-2.5 text-right text-gray-500">{r.dec}</td>
                          <td className="px-4 py-2.5 text-right text-gray-500">{r.jan}</td>
                          <td className="px-4 py-2.5 text-right text-gray-500">{r.fev}</td>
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
              {filteredTop50.length === 0 && <div className="text-center py-12 text-gray-400">Aucun résultat</div>}
            </div>
          </div>
        )}

        {/* ── STOCK SIM < 5 ── */}
        {tab === "stock" && (
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <div className="bg-red-100 border border-red-200 rounded-lg p-3"><span className="text-red-600 text-2xl">⚠️</span></div>
              <div>
                <h2 className="text-lg font-semibold text-gray-900">Alerte stock SIM — {stockFaible.length} PDV critiques</h2>
                <p className="text-sm text-gray-500">Stock total &lt; 5 unités (toutes gammes) — à réassortir en priorité pour ne pas manquer des ventes SIM Pass</p>
              </div>
            </div>
            <div className="bg-white rounded-xl border border-red-100 shadow-sm overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-red-50 border-b border-red-100">
                      <th className="text-left px-4 py-3 font-semibold text-red-700">Point de vente</th>
                      <th className="text-left px-4 py-3 font-semibold text-red-700">Ville</th>
                      <th className="text-left px-4 py-3 font-semibold text-red-700">Commercial</th>
                      <th className="text-right px-4 py-3 font-semibold text-red-700">SIM 0€</th>
                      <th className="text-right px-4 py-3 font-semibold text-red-700">SIM 9,99€</th>
                      <th className="text-right px-4 py-3 font-semibold text-red-700">SIM 14,99€</th>
                      <th className="text-right px-4 py-3 font-semibold text-red-700">SIM 19,99€</th>
                      <th className="text-right px-4 py-3 font-semibold text-red-700">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {stockFaible.map((r, i) => (
                      <tr key={r.code} className={`border-b border-red-50 hover:bg-red-50 transition-colors ${i % 2 === 0 ? "bg-white" : "bg-red-50/30"}`}>
                        <td className="px-4 py-2.5">
                          <div className="font-medium text-gray-900 capitalize">{r.name}</div>
                          <div className="text-xs text-gray-400">{r.code}</div>
                        </td>
                        <td className="px-4 py-2.5 text-gray-600 capitalize">{r.town.toLowerCase()}</td>
                        <td className="px-4 py-2.5 text-gray-600 text-xs capitalize">{r.rep.split(" ")[0].toLowerCase()} {r.rep.split(" ")[1]}</td>
                        <td className="px-4 py-2.5 text-right"><span className={r.sim0 > 0 ? "text-gray-700 font-medium" : "text-gray-300"}>{r.sim0}</span></td>
                        <td className="px-4 py-2.5 text-right"><span className={r.sim9 > 0 ? "text-gray-700 font-medium" : "text-gray-300"}>{r.sim9}</span></td>
                        <td className="px-4 py-2.5 text-right"><span className={r.sim14 > 0 ? "text-gray-700 font-medium" : "text-gray-300"}>{r.sim14}</span></td>
                        <td className="px-4 py-2.5 text-right"><span className={r.sim19 > 0 ? "text-gray-700 font-medium" : "text-gray-300"}>{r.sim19}</span></td>
                        <td className="px-4 py-2.5 text-right">
                          <Badge color={r.total <= 1 ? "bg-red-200 text-red-800" : r.total <= 3 ? "bg-orange-100 text-orange-700" : "bg-yellow-100 text-yellow-700"}>
                            {r.total}
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
