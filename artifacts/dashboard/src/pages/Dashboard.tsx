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
} from "recharts";

const OBJECTIF_AVRIL = 700;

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

function KpiCard({
  label,
  value,
  sub,
  color,
  icon,
  alert,
}: {
  label: string;
  value: string | number;
  sub?: string;
  color: string;
  icon: string;
  alert?: boolean;
}) {
  return (
    <div
      className={`bg-white rounded-xl border shadow-sm p-4 flex flex-col gap-2 ${
        alert ? "border-red-300 bg-red-50" : "border-gray-100"
      }`}
    >
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-gray-500 uppercase tracking-wide">{label}</span>
        <span className={`text-xl ${color}`}>{icon}</span>
      </div>
      <div className={`text-2xl font-bold ${alert ? "text-red-600" : "text-gray-900"}`}>{value}</div>
      {sub && <div className="text-xs text-gray-400">{sub}</div>}
    </div>
  );
}

type Tab = "apercu" | "portails" | "top50" | "stock";

export default function Dashboard() {
  const [tab, setTab] = useState<Tab>("apercu");
  const [portailSearch, setPortailSearch] = useState("");
  const [top50Search, setTop50Search] = useState("");

  const { globalStats, top50GAs, portailsPlus30, stockFaible } = data as typeof data;

  const evolutionGAs = [
    { mois: "Déc", gas: globalStats.totalGAsDec },
    { mois: "Jan", gas: globalStats.totalGAsJan },
    { mois: "Fév", gas: globalStats.totalGAsFev },
    { mois: "Mars", gas: globalStats.totalGAsMars },
    { mois: "Avr (obj)", gas: OBJECTIF_AVRIL },
  ];

  const progressVersObjectif = Math.min(
    Math.round((globalStats.totalGAsMars / OBJECTIF_AVRIL) * 100),
    100
  );
  const deltaMarsVsFev = globalStats.totalGAsMars - globalStats.totalGAsFev;
  const deltaPct = Math.round((deltaMarsVsFev / globalStats.totalGAsFev) * 100);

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

  const tabs: { id: Tab; label: string; count?: number }[] = [
    { id: "apercu", label: "Aperçu" },
    { id: "portails", label: "Portails > 30€", count: portailsPlus30.length },
    { id: "top50", label: "Top 50 GA's", count: 50 },
    { id: "stock", label: "Stock SIM < 5", count: stockFaible.length },
  ];

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <div className="bg-white border-b border-gray-200 px-6 py-4">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <div>
            <h1 className="text-xl font-bold text-gray-900">Dashboard Commercial</h1>
            <p className="text-sm text-gray-500 mt-0.5">
              Données Mars 2025 — Objectif Avril : <span className="font-semibold text-blue-600">{OBJECTIF_AVRIL} GA's</span>
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs text-gray-400">Dernier export : 31/03/2025</span>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="bg-white border-b border-gray-200 px-6">
        <div className="max-w-7xl mx-auto flex gap-1">
          {tabs.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`flex items-center gap-1.5 px-4 py-3 text-sm font-medium border-b-2 transition-colors ${
                tab === t.id
                  ? "border-blue-600 text-blue-600"
                  : "border-transparent text-gray-500 hover:text-gray-700"
              }`}
            >
              {t.label}
              {t.count !== undefined && (
                <span
                  className={`text-xs px-1.5 py-0.5 rounded-full ${
                    tab === t.id ? "bg-blue-100 text-blue-700" : "bg-gray-100 text-gray-600"
                  }`}
                >
                  {t.count}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-6 py-6">
        {/* APERCU TAB */}
        {tab === "apercu" && (
          <div className="space-y-6">
            {/* Objectif Avril Banner */}
            <div className="bg-gradient-to-r from-blue-600 to-blue-700 rounded-xl p-5 text-white">
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-blue-100 text-sm font-medium">Progression vers l'objectif Avril</p>
                  <p className="text-3xl font-bold mt-1">
                    {globalStats.totalGAsMars} <span className="text-blue-200 text-xl">/ {OBJECTIF_AVRIL} GA's</span>
                  </p>
                  <p className="text-blue-100 text-sm mt-1">
                    Il manque <span className="font-bold text-white">{Math.max(0, OBJECTIF_AVRIL - globalStats.totalGAsMars)} GA's</span> pour atteindre l'objectif d'avril
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-5xl font-black">{progressVersObjectif}%</p>
                  <p className="text-blue-200 text-xs mt-1">atteint en Mars</p>
                </div>
              </div>
              <div className="mt-4 bg-blue-800 rounded-full h-3">
                <div
                  className="bg-white rounded-full h-3 transition-all"
                  style={{ width: `${progressVersObjectif}%` }}
                />
              </div>
              <p className="text-blue-200 text-xs mt-2">
                Tendance : +{deltaPct}% vs Février ({deltaMarsVsFev > 0 ? "+" : ""}{deltaMarsVsFev} GA's)
                {deltaMarsVsFev > 0 ? " — bonne dynamique !" : " — attention à la baisse"}
              </p>
            </div>

            {/* KPI Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
              <KpiCard
                label="Total PDV"
                value={globalStats.totalPDV.toLocaleString("fr-FR")}
                sub="Points de vente"
                color="text-blue-600"
                icon="🏪"
              />
              <KpiCard
                label="Actifs Mars"
                value={globalStats.actifsMars}
                sub={`${Math.round((globalStats.actifsMars / globalStats.totalPDV) * 100)}% du parc`}
                color="text-green-600"
                icon="✅"
              />
              <KpiCard
                label="GA's Mars"
                value={globalStats.totalGAsMars.toLocaleString("fr-FR")}
                sub={`+${deltaPct}% vs Février`}
                color="text-blue-600"
                icon="📶"
              />
              <KpiCard
                label="Portail Activé"
                value={globalStats.portailActive.toLocaleString("fr-FR")}
                sub="PDV avec portail actif"
                color="text-indigo-600"
                icon="🌐"
              />
              <KpiCard
                label="Portail Rechargé"
                value={globalStats.portailRecharge.toLocaleString("fr-FR")}
                sub="PDV ayant rechargé"
                color="text-purple-600"
                icon="💳"
              />
              <KpiCard
                label="QR Code Mars"
                value={globalStats.qrCode}
                sub="Transactions QR"
                color="text-teal-600"
                icon="📱"
              />
              <KpiCard
                label="Portails > 30€"
                value={globalStats.portailsPlus30Count}
                sub="Solde disponible > 30€"
                color="text-orange-600"
                icon="💰"
              />
              <KpiCard
                label="SIM 0€ (stock)"
                value={globalStats.totalSim0.toLocaleString("fr-FR")}
                sub="Stock théorique"
                color="text-gray-600"
                icon="📦"
              />
              <KpiCard
                label="SIM Pass 9,99€"
                value={globalStats.totalSimPass999.toLocaleString("fr-FR")}
                sub="Stock théorique"
                color="text-blue-600"
                icon="📦"
              />
              <KpiCard
                label="Stock SIM < 5"
                value={globalStats.stockFaibleCount}
                sub="PDV en alerte stock"
                color="text-red-600"
                icon="⚠️"
                alert={globalStats.stockFaibleCount > 0}
              />
            </div>

            {/* Charts row */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Evolution GA's */}
              <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
                <h2 className="font-semibold text-gray-800 mb-1">Evolution GA's — Déc → Avr</h2>
                <p className="text-xs text-gray-400 mb-4">
                  Objectif avril : <span className="font-bold text-blue-600">{OBJECTIF_AVRIL}</span>
                </p>
                <ResponsiveContainer width="100%" height={220}>
                  <LineChart data={evolutionGAs}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                    <XAxis dataKey="mois" tick={{ fontSize: 12 }} />
                    <YAxis tick={{ fontSize: 12 }} />
                    <Tooltip />
                    <ReferenceLine y={OBJECTIF_AVRIL} stroke="#3b82f6" strokeDasharray="4 4" label={{ value: "Obj. Avril", fill: "#3b82f6", fontSize: 11 }} />
                    <Line
                      type="monotone"
                      dataKey="gas"
                      stroke="#3b82f6"
                      strokeWidth={2.5}
                      dot={{ fill: "#3b82f6", r: 5 }}
                      name="GA's"
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>

              {/* Top 10 GA's bar */}
              <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
                <h2 className="font-semibold text-gray-800 mb-1">Top 15 PDV — GA's Mars vs Février</h2>
                <p className="text-xs text-gray-400 mb-4">Comparaison mensuelle des meilleurs performers</p>
                <ResponsiveContainer width="100%" height={220}>
                  <BarChart data={topGasChart} layout="vertical">
                    <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" horizontal={false} />
                    <XAxis type="number" tick={{ fontSize: 11 }} />
                    <YAxis dataKey="name" type="category" tick={{ fontSize: 10 }} width={100} />
                    <Tooltip
                      formatter={(v, n) => [v, n === "mars" ? "Mars" : "Février"]}
                      labelFormatter={(l) => topGasChart.find((r) => r.name === l)?.fullName ?? l}
                    />
                    <Legend formatter={(v) => (v === "mars" ? "Mars" : "Février")} />
                    <Bar dataKey="fev" fill="#bfdbfe" radius={[0, 3, 3, 0]} name="fev" />
                    <Bar dataKey="mars" fill="#3b82f6" radius={[0, 3, 3, 0]} name="mars" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Actions recommandées pour Avril */}
            <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
              <h2 className="font-semibold text-gray-800 mb-4">Actions pour atteindre l'objectif Avril ({OBJECTIF_AVRIL} GA's)</h2>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="bg-orange-50 border border-orange-200 rounded-lg p-4">
                  <div className="text-orange-600 text-lg font-bold">{globalStats.portailsPlus30Count} portails</div>
                  <div className="text-sm text-orange-800 font-medium mt-1">Solde disponible &gt; 30€</div>
                  <div className="text-xs text-orange-600 mt-2">
                    Ces points ont du crédit non utilisé. Les contacter pour déclencher des ventes.
                  </div>
                </div>
                <div className="bg-red-50 border border-red-200 rounded-lg p-4">
                  <div className="text-red-600 text-lg font-bold">{globalStats.stockFaibleCount} PDV</div>
                  <div className="text-sm text-red-800 font-medium mt-1">Stock SIM critique (&lt; 5 unités)</div>
                  <div className="text-xs text-red-600 mt-2">
                    Risque de rupture. Réassortir en priorité pour ne pas manquer des ventes.
                  </div>
                </div>
                <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
                  <div className="text-blue-600 text-lg font-bold">
                    {globalStats.actifsMars} actifs / {globalStats.totalPDV} total
                  </div>
                  <div className="text-sm text-blue-800 font-medium mt-1">PDV à réactiver</div>
                  <div className="text-xs text-blue-600 mt-2">
                    {globalStats.totalPDV - globalStats.actifsMars} PDV inactifs en Mars — potentiel d'activation pour Avril.
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* PORTAILS > 30€ TAB */}
        {tab === "portails" && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-semibold text-gray-900">Portails avec solde &gt; 30€</h2>
                <p className="text-sm text-gray-500">{portailsPlus30.length} points de vente concernés</p>
              </div>
              <input
                type="search"
                placeholder="Rechercher…"
                value={portailSearch}
                onChange={(e) => setPortailSearch(e.target.value)}
                className="border border-gray-200 rounded-lg px-3 py-2 text-sm w-56 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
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
                      <th className="text-center px-4 py-3 font-semibold text-gray-600">Statut</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredPortails.map((r, i) => (
                      <tr
                        key={r.code}
                        className={`border-b border-gray-50 hover:bg-blue-50 transition-colors ${
                          i % 2 === 0 ? "bg-white" : "bg-gray-50/40"
                        }`}
                      >
                        <td className="px-4 py-2.5 text-gray-400 font-mono text-xs">{i + 1}</td>
                        <td className="px-4 py-2.5">
                          <div className="font-medium text-gray-900 capitalize">{r.name}</div>
                          <div className="text-xs text-gray-400">{r.code}</div>
                        </td>
                        <td className="px-4 py-2.5 text-gray-600 capitalize">{r.town.toLowerCase()}</td>
                        <td className="px-4 py-2.5 text-gray-600 text-xs capitalize">
                          {r.rep.split(" ")[0].toLowerCase()} {r.rep.split(" ")[1]}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <span
                            className={`font-bold ${
                              r.portail >= 200
                                ? "text-red-600"
                                : r.portail >= 100
                                ? "text-orange-600"
                                : "text-yellow-600"
                            }`}
                          >
                            {formatEur(r.portail)}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <span
                            className={`font-semibold ${
                              r.gasMars >= 10
                                ? "text-green-600"
                                : r.gasMars >= 5
                                ? "text-blue-600"
                                : r.gasMars === 0
                                ? "text-red-500"
                                : "text-gray-600"
                            }`}
                          >
                            {r.gasMars}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-center">
                          <Badge
                            color={
                              r.actif === "Actif"
                                ? "bg-green-100 text-green-700"
                                : "bg-red-100 text-red-600"
                            }
                          >
                            {r.actif}
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {filteredPortails.length === 0 && (
                <div className="text-center py-12 text-gray-400">Aucun résultat</div>
              )}
            </div>
          </div>
        )}

        {/* TOP 50 GA's TAB */}
        {tab === "top50" && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-semibold text-gray-900">Top 50 points de vente — GA's Mars 2025</h2>
                <p className="text-sm text-gray-500">Classement par nombre de GA's en mars</p>
              </div>
              <input
                type="search"
                placeholder="Rechercher…"
                value={top50Search}
                onChange={(e) => setTop50Search(e.target.value)}
                className="border border-gray-200 rounded-lg px-3 py-2 text-sm w-56 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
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
                        <tr
                          key={r.code}
                          className={`border-b border-gray-50 hover:bg-blue-50 transition-colors ${
                            i % 2 === 0 ? "bg-white" : "bg-gray-50/40"
                          }`}
                        >
                          <td className="px-4 py-2.5">
                            <span
                              className={`inline-flex items-center justify-center w-6 h-6 rounded-full text-xs font-bold ${
                                rank === 1
                                  ? "bg-yellow-400 text-yellow-900"
                                  : rank === 2
                                  ? "bg-gray-300 text-gray-700"
                                  : rank === 3
                                  ? "bg-orange-300 text-orange-800"
                                  : "bg-gray-100 text-gray-600"
                              }`}
                            >
                              {rank}
                            </span>
                          </td>
                          <td className="px-4 py-2.5">
                            <div className="font-medium text-gray-900 capitalize">{r.name}</div>
                            <div className="text-xs text-gray-400">{r.code}</div>
                          </td>
                          <td className="px-4 py-2.5 text-gray-600 capitalize">{r.town.toLowerCase()}</td>
                          <td className="px-4 py-2.5 text-gray-600 text-xs capitalize">
                            {r.rep.split(" ")[0].toLowerCase()} {r.rep.split(" ")[1]}
                          </td>
                          <td className="px-4 py-2.5 text-right text-gray-500">{r.dec}</td>
                          <td className="px-4 py-2.5 text-right text-gray-500">{r.jan}</td>
                          <td className="px-4 py-2.5 text-right text-gray-500">{r.fev}</td>
                          <td className="px-4 py-2.5 text-right">
                            <span className="font-bold text-blue-600">{r.mars}</span>
                          </td>
                          <td className="px-4 py-2.5 text-right font-semibold text-gray-700">{r.total}</td>
                          <td className="px-4 py-2.5 text-right">
                            <span
                              className={
                                r.portail > 30 ? "text-orange-600 font-semibold" : "text-gray-500"
                              }
                            >
                              {formatEur(r.portail)}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {filteredTop50.length === 0 && (
                <div className="text-center py-12 text-gray-400">Aucun résultat</div>
              )}
            </div>
          </div>
        )}

        {/* STOCK SIM < 5 TAB */}
        {tab === "stock" && (
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <div className="bg-red-100 border border-red-200 rounded-lg p-3">
                <span className="text-red-600 text-2xl">⚠️</span>
              </div>
              <div>
                <h2 className="text-lg font-semibold text-gray-900">
                  Alerte stock SIM — {stockFaible.length} points de vente critiques
                </h2>
                <p className="text-sm text-gray-500">
                  Stock total inférieur à 5 unités (toutes gammes confondues)
                </p>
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
                      <tr
                        key={r.code}
                        className={`border-b border-red-50 hover:bg-red-50 transition-colors ${
                          i % 2 === 0 ? "bg-white" : "bg-red-50/30"
                        }`}
                      >
                        <td className="px-4 py-2.5">
                          <div className="font-medium text-gray-900 capitalize">{r.name}</div>
                          <div className="text-xs text-gray-400">{r.code}</div>
                        </td>
                        <td className="px-4 py-2.5 text-gray-600 capitalize">{r.town.toLowerCase()}</td>
                        <td className="px-4 py-2.5 text-gray-600 text-xs capitalize">
                          {r.rep.split(" ")[0].toLowerCase()} {r.rep.split(" ")[1]}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <span className={r.sim0 > 0 ? "text-gray-700 font-medium" : "text-gray-300"}>
                            {r.sim0}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <span className={r.sim9 > 0 ? "text-gray-700 font-medium" : "text-gray-300"}>
                            {r.sim9}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <span className={r.sim14 > 0 ? "text-gray-700 font-medium" : "text-gray-300"}>
                            {r.sim14}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <span className={r.sim19 > 0 ? "text-gray-700 font-medium" : "text-gray-300"}>
                            {r.sim19}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <Badge
                            color={
                              r.total <= 1
                                ? "bg-red-200 text-red-800"
                                : r.total <= 3
                                ? "bg-orange-100 text-orange-700"
                                : "bg-yellow-100 text-yellow-700"
                            }
                          >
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
