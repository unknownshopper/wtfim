/* WTFIM — seguimiento de cobros
   Modelo: clientes -> servicios mensuales (concepto + monto c/u)
           y cargos únicos (proyectos / deudas).
   Datos persistidos en localStorage bajo la llave "wtfim-v2". */

const LS_KEY = "wtfim-v2";
const MONTHS = ["Ene","Feb","Mar","Abr","May","Jun","Jul","Ago","Sep","Oct","Nov","Dic"];
const PALETTE = ["#6c8cff","#34d399","#fbbf24","#f87171","#c084fc","#22d3ee","#fb923c","#a3e635","#f472b6","#94a3b8"];

/* ---------- Estado ---------- */

function currentPeriod() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function seedData() {
  const y = currentPeriod().slice(0, 4);
  const clients = [
    { id: "c-pct",       name: "PCT",        color: PALETTE[0], active: true, notes: "" },
    { id: "c-jadersvp",  name: "JADERSVP",   color: PALETTE[1], active: true, notes: "" },
    { id: "c-patanegra", name: "Pata Negra", color: PALETTE[2], active: true, notes: "Paga cada mes" },
    { id: "c-clc",       name: "CLC",        color: PALETTE[3], active: true, notes: "" },
    { id: "c-portofino", name: "Portofino",  color: PALETTE[4], active: true, notes: "" },
  ];
  const services = [
    { id: "s-pct",       clientId: "c-pct",       name: "Iguala",                   amount: 0,     payDay: 10, startPeriod: "2026-10",      active: true },
    { id: "s-jadersvp",  clientId: "c-jadersvp",  name: "Iguala",                   amount: 0,     payDay: 10, startPeriod: currentPeriod(), active: true },
    { id: "s-patanegra", clientId: "c-patanegra", name: "Iguala",                   amount: 0,     payDay: 10, startPeriod: currentPeriod(), active: true },
    { id: "s-clc",       clientId: "c-clc",       name: "Evaluación 16 sucursales", amount: 19800, payDay: 10, startPeriod: "2026-10",      active: true },
    { id: "s-portofino", clientId: "c-portofino", name: "Manejo de redes",          amount: 3000,  payDay: 10, startPeriod: "2026-10",      active: true },
  ];
  const charges = [
    // PCT ya pagó la iguala de oct, nov y dic
    ...["10", "11", "12"].map(m => ({
      id: uid(), clientId: "c-pct", serviceId: "s-pct", kind: "mensualidad",
      period: `${y}-${m}`, concept: `Iguala ${MONTHS[parseInt(m, 10) - 1]} ${y}`,
      amount: 0, status: "pagado", paidDate: `${y}-${m}-05`, notes: "", createdAt: Date.now(),
    })),
    // Portofino debe $10,000 del desarrollo del sitio
    { id: uid(), clientId: "c-portofino", serviceId: null, kind: "cargo",
      period: "2026-10", concept: "Desarrollo sitio web", amount: 10000,
      status: "pendiente", paidDate: "", notes: "", createdAt: Date.now() },
  ];
  return { clients, services, charges, accounts: seedAccounts(), expenseTemplates: seedExpenseTemplates(), expenses: [] };
}

/* ---------- Finanzas personales: cuentas y gastos ---------- */

const EXP_CATS = ["Vivienda", "Servicios", "Comida", "Transporte", "Comunicaciones", "Suscripciones", "Gas", "Salud", "Otros"];
const ACCT_TYPES = { efectivo: "Efectivo", debito: "Débito", credito: "Crédito" };

function seedAccounts() {
  return [
    { id: "a-cash", name: "Efectivo", type: "efectivo", balance: 0, active: true },
    { id: "a-tdd",  name: "TDD",     type: "debito",   balance: 0, active: true },
    { id: "a-tdc",  name: "TDC",     type: "credito",  balance: 0, active: true },
  ];
}

const FREQ_LABEL = { 1: "Cada mes", 2: "Bimestral", 3: "Trimestral", 6: "Semestral", 12: "Anual" };

function seedExpenseTemplates() {
  // freq: cada cuántos meses se genera · domiciliado: se marca pagado solo al llegar su mes
  // coverClientId/coverAmount: porción de cada ocurrencia que cubren los cobros de ese cliente
  // variants: sub-elementos con monto propio (Apps, líneas de celular, gasolineras/vehículos)
  const v = label => ({ id: uid(), label, amount: 0 });
  const t = (name, category, accountId, extra = {}) => ({
    id: uid(), name, category, amount: 0, payDay: null, accountId,
    freq: 1, domiciliado: false, coverClientId: null, coverAmount: 0,
    variants: null, backfill: false, startPeriod: currentPeriod(), active: true, ...extra,
  });
  return [
    t("Renta",      "Vivienda",       "a-tdd", { coverClientId: "c-clc", backfill: true }),
    t("Luz",        "Servicios",      "a-tdd", { freq: 2, domiciliado: true, coverClientId: "c-clc", backfill: true }),
    t("Internet",   "Servicios",      "a-tdc", { domiciliado: true, coverClientId: "c-clc", backfill: true }),
    t("Comida",     "Comida",         "a-tdc", { backfill: true }),
    t("Gasolina",   "Transporte",     "a-tdd", { variants: [v("Royal Enfield"), v("Carabela")], backfill: true }),
    t("Celular",    "Comunicaciones", "a-tdc", { domiciliado: true, variants: [v("Plan …855"), v("Recarga …082")], backfill: true }),
    t("Apps",       "Suscripciones",  "a-tdc", { variants: [v("IA"), v("Firebase"), v("Google"), v("Facebook")], backfill: true }),
    t("Medicinas",  "Salud",          "a-tdc", { backfill: true }),
    t("Servicios Shoppers",  "Servicios", "a-tdd"),
    t("Operación Shoppers",  "Servicios", "a-tdc"),
    t("Edición de videos",  "Servicios", "a-tdd"),
  ];
}

// Rellena las colecciones de finanzas en datos viejos (pre-gastos) o importados
function ensureFinance(s) {
  if (!Array.isArray(s.accounts)) s.accounts = seedAccounts();
  if (!Array.isArray(s.expenseTemplates)) s.expenseTemplates = seedExpenseTemplates();
  if (!Array.isArray(s.expenses)) s.expenses = [];
  s.accounts.forEach(a => {
    if (!ACCT_TYPES[a.type]) a.type = "efectivo";
    if (typeof a.balance !== "number") a.balance = 0;
  });
  migrateFinanceV2(s);
  // Los gastos "de siempre" sí generan historial de meses anteriores
  const CORE_BACKFILL = ["Renta", "Luz", "Internet", "Comida", "Gasolina", "Celular", "Apps", "Medicinas"];
  s.expenseTemplates.forEach(t => {
    if (CORE_BACKFILL.includes(t.name) && t.backfill === undefined) t.backfill = true;
  });
  return s;
}

// Una sola vez: campos nuevos de plantilla (frecuencia, domiciliado, fondo CLC)
// y la plantilla "Medicinas". No pisa montos ni cuentas ya editados por el usuario
// salvo las asignaciones pedidas explícitamente.
function migrateFinanceV2(s) {
  if ((s.financeV2 || 0) >= 6) return;
  s.financeV2 = 6;
  const byName = n => s.expenseTemplates.find(t => t.name === n);
  const hasCLC = (s.clients || []).some(c => c.id === "c-clc");
  const def = {
    Renta:     { accountId: "a-tdd", coverClientId: hasCLC ? "c-clc" : null },
    Luz:       { freq: 2, domiciliado: true, coverClientId: hasCLC ? "c-clc" : null },
    Internet:  { domiciliado: true, coverClientId: hasCLC ? "c-clc" : null },
    Comida:    { accountId: "a-tdc" },
    Celular:   { domiciliado: true },
    Apps:      { accountId: "a-tdc" },
  };
  // Variantes para plantillas que las tienen definidas (Apps, Celular, Gasolina)
  const VARIANTS_DEF = {
    Apps:      ["IA", "Firebase", "Google", "Facebook"],
    Celular:   ["Plan …855", "Recarga …082"],
    Gasolina:  ["Royal Enfield", "Carabela"],
    Gas:       ["Royal Enfield", "Carabela"],
  };
  for (const t of s.expenseTemplates) {
    if (!t.freq) t.freq = 1;
    if (typeof t.domiciliado !== "boolean") t.domiciliado = false;
    if (t.coverClientId === undefined) t.coverClientId = null;
    if (typeof t.coverAmount !== "number") t.coverAmount = 0;
    if (!Array.isArray(t.variants)) t.variants = null;
    const d = def[t.name];
    if (d) Object.assign(t, d);
    const vnames = VARIANTS_DEF[t.name];
    if (vnames && !t.variants?.length) {
      // Conserva el monto previo en la primera variante para no perderlo
      t.variants = vnames.map((label, i) => ({
        id: uid(), label, amount: i === 0 ? (t.amount || 0) : 0,
      }));
      t.amount = 0;
    }
  }
  if (!byName("Medicinas")) {
    s.expenseTemplates.push({
      id: uid(), name: "Medicinas", category: "Salud", amount: 0, payDay: null,
      accountId: "a-tdc", freq: 1, domiciliado: false, coverClientId: null,
      coverAmount: 0, startPeriod: currentPeriod(), active: true,
    });
  }
  // Gastos fijos pedidos por el usuario:
  // Servicios Shoppers se paga por transferencia (TDD), Operación Shoppers con TDC
  const shoppersDef = {
    "Servicios Shoppers": "a-tdd",
    "Operación Shoppers": "a-tdc",
    "Edición de videos": "a-tdd",
  };
  for (const [name, acc] of Object.entries(shoppersDef)) {
    const t = byName(name);
    if (!t) {
      s.expenseTemplates.push({
        id: uid(), name, category: "Servicios", amount: 0, payDay: null,
        accountId: acc, freq: 1, domiciliado: false, coverClientId: null,
        coverAmount: 0, variants: null, startPeriod: currentPeriod(), active: true,
      });
    } else {
      t.accountId = acc;
    }
  }
  // Registros de gasto creados antes de las variantes: se reasignan a la
  // primera variante de su plantilla (mismo monto/estatus, no mueve saldos).
  for (const t of s.expenseTemplates) {
    if (!t.variants?.length) continue;
    const first = t.variants[0];
    for (const e of s.expenses) {
      if (e.templateId === t.id && !e.variantId) {
        e.variantId = first.id;
        e.concept = `${t.name} · ${first.label}`;
      }
    }
  }
}

// Migra datos del modelo v1 (iguala única por cliente + payments)
function migrateV1(s) {
  const services = [];
  const svcFor = {};
  s.clients.forEach(c => {
    const sv = { id: uid(), clientId: c.id, name: "Iguala", amount: c.iguala || 0,
                 payDay: c.payDay || 10, startPeriod: null, active: true };
    services.push(sv);
    svcFor[c.id] = sv;
    delete c.iguala; delete c.payDay;
  });
  s.charges = (s.payments || []).map(p => ({
    id: p.id || uid(), clientId: p.clientId,
    serviceId: p.type === "iguala" ? (svcFor[p.clientId]?.id || null) : null,
    kind: p.type === "iguala" ? "mensualidad" : "cargo",
    concept: p.concept || "", period: p.period, amount: p.amount || 0,
    status: p.status === "pagado" ? "pagado" : "pendiente",
    paidDate: p.paidDate || "", notes: p.notes || "", createdAt: p.createdAt || Date.now(),
  }));
  services.forEach(sv => {
    const per = s.charges.filter(c => c.serviceId === sv.id).map(c => c.period).sort();
    sv.startPeriod = per[0] || currentPeriod();
  });
  delete s.payments;
  s.services = services;
  return s;
}

function uid() {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
}

function load() {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (raw) {
      const s = JSON.parse(raw);
      if (s && Array.isArray(s.clients) && Array.isArray(s.charges)) return ensureFinance(s);
      if (s && Array.isArray(s.clients) && Array.isArray(s.payments)) return ensureFinance(migrateV1(s));
    }
  } catch (e) { /* datos corruptos -> resembrar */ }
  // Semilla fresca: savedAt 0 y SIN push remoto, para que la nube siempre la reemplace
  const s = seedData();
  s.savedAt = 0;
  localStorage.setItem(LS_KEY, JSON.stringify(s));
  return s;
}

function save(s = state) {
  s.savedAt = Date.now();
  localStorage.setItem(LS_KEY, JSON.stringify(s));
  queueRemoteSave();
}

let state = load();
const bootSavedAt = state.savedAt || 0; // savedAt real al arrancar: los backfills del primer render no deben hacer "más nuevo" al local
let ui = {
  tab: "mensualidades",
  qStart: quarterStart(),
  cardRange: 1,   // 1 = mes | 3 = trimestre | 6 = semestre (anclado a la vista)
  sort: null,     // name-asc | name-desc | paid | pend | fecha | fecha-desc | null
  sortMonth: null,// mes cuyo criterio de fecha usa el orden "fecha"
  selMonth: null, // mes elegido para las tarjetas cuando cardRange = 1
  expMonth: currentPeriod(), // mes visible en la pestaña Gastos
  gRange: 6,                 // meses visibles en Gráficas
};

/* ---------- Helpers ---------- */

const fmt = n => new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", maximumFractionDigits: 0 }).format(n || 0);
const clientById = id => state.clients.find(c => c.id === id);
const monthOf = p => parseInt(p.slice(5, 7), 10);
const yearOf = p => parseInt(p.slice(0, 4), 10);
const periodLabel = p => `${MONTHS[monthOf(p) - 1]} ${yearOf(p)}`;

function effectiveStatus(p) {
  if (p.status === "pendiente" && p.period < currentPeriod()) return "vencido";
  return p.status;
}

const STATUS_LABEL = { pagado: "Pagado", pendiente: "Pendiente", vencido: "Vencido" };
const KIND_LABEL = { mensualidad: "Mensualidad", cargo: "Cargo único" };

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function clientTag(c, cls = "") {
  const style = cls ? "" : ` style="background:${esc(c.color)}"`;
  return `<span class="client-tag ${cls}"${style}>${esc(c.name)}</span>`;
}

const serviceById = id => state.services.find(s => s.id === id);

// 'YYYY-MM' + delta meses
function shiftPeriod(p, delta) {
  let [y, m] = p.split("-").map(Number);
  m += delta;
  while (m > 12) { m -= 12; y++; }
  while (m < 1) { m += 12; y--; }
  return `${y}-${String(m).padStart(2, "0")}`;
}

// Primer mes del trimestre que contiene `p` ('YYYY-MM')
function quarterStart(p = currentPeriod()) {
  const [y, m] = p.split("-").map(Number);
  return `${y}-${String(Math.floor((m - 1) / 3) * 3 + 1).padStart(2, "0")}`;
}

// Etiqueta "Oct–Dic 2026" para el trimestre que inicia en `s`
function quarterLabel(s) {
  return `${MONTHS[monthOf(s) - 1]}–${MONTHS[monthOf(shiftPeriod(s, 2)) - 1]} ${yearOf(s)}`;
}

// Itera periodos 'YYYY-MM' de `from` a `to` inclusive
function eachPeriod(from, to) {
  const out = [];
  let [y, m] = from.split("-").map(Number);
  const [ey, em] = to.split("-").map(Number);
  while (y < ey || (y === ey && m <= em)) {
    out.push(`${y}-${String(m).padStart(2, "0")}`);
    if (++m > 12) { m = 1; y++; }
  }
  return out;
}

const mensualidadFor = (serviceId, period) =>
  state.charges.find(c => c.kind === "mensualidad" && c.serviceId === serviceId && c.period === period);

// Monto esperado para `period`: el último cobro registrado del servicio;
// si no hay ninguno, el monto base del servicio.
function expectedAmount(sv, period) {
  const prev = state.charges
    .filter(c => c.serviceId === sv.id && c.kind === "mensualidad" && c.period < period)
    .sort((a, b) => b.period.localeCompare(a.period))[0];
  return prev ? prev.amount : sv.amount;
}

// Mensualidades que "deberían" existir pero aún no se han registrado
function virtualPendings(toPeriod = currentPeriod()) {
  return state.services
    .filter(sv => sv.active && clientById(sv.clientId)?.active)
    .flatMap(sv => eachPeriod(sv.startPeriod, toPeriod)
      .filter(period => !mensualidadFor(sv.id, period))
      .map(period => ({
        id: null, virtual: true, clientId: sv.clientId, serviceId: sv.id,
        kind: "mensualidad", period,
        concept: `${sv.name} ${periodLabel(period)}`,
        amount: expectedAmount(sv, period), status: "pendiente", paidDate: "", notes: "",
      })));
}

/* ---------- Gastos: cuentas, plantilla fija y eventuales ---------- */

const acctById = id => state.accounts.find(a => a.id === id);
// variantId: null/undefined = gasto sin variantes
const expenseFor = (templateId, period, variantId = null) =>
  state.expenses.find(e => e.templateId === templateId && e.period === period
    && (e.variantId || null) === variantId);

// Meses transcurridos entre dos periodos 'YYYY-MM'
function monthsBetween(a, b) {
  const [y1, m1] = a.split("-").map(Number);
  const [y2, m2] = b.split("-").map(Number);
  return (y2 - y1) * 12 + (m2 - m1);
}

// Porción del gasto cubierta por cobros de un cliente (fondo).
// coverAmount 0/vacío con coverClientId = cobertura total.
function expenseFundedPart(e) {
  if (!e.coverClientId) return 0;
  return e.coverAmount > 0 ? Math.min(e.coverAmount, e.amount) : e.amount;
}

// Saldo del fondo de un cliente: todo lo cobrado (pagado) menos lo ya consumido por gastos cubiertos
function clientFundBalance(clientId) {
  const cobrado = state.charges
    .filter(p => p.clientId === clientId && p.status === "pagado" && !p.historico)
    .reduce((s, p) => s + p.amount, 0);
  const usado = state.expenses
    .filter(e => e.status === "pagado" && e.coverClientId === clientId)
    .reduce((s, e) => s + expenseFundedPart(e), 0);
  return cobrado - usado;
}

// Efecto de un gasto PAGADO: la parte cubierta sale del fondo del cliente;
// el resto mueve la cuenta (débito/efectivo resta; crédito/TDC suma al adeudo).
// Registros marcados "historico" son gastos pasados ya reflejados en el saldo:
// se ven como pagados pero no vuelven a mover las cuentas.
function addExpenseContribution(e) {
  if (e.historico || e.status !== "pagado") return;
  const covered = expenseFundedPart(e);
  const rest = e.amount - covered;
  const a = acctById(e.accountId);
  if (rest && a) a.balance += a.type === "credito" ? rest : -rest;
}

function removeExpenseContribution(e) {
  if (e.historico || e.status !== "pagado") return;
  const covered = expenseFundedPart(e);
  const rest = e.amount - covered;
  const a = acctById(e.accountId);
  if (rest && a) a.balance -= a.type === "credito" ? rest : -rest;
}

/* Cobros: si un pago está marcado "pagado" y tiene accountId, el dinero entra
   a esa cuenta (efectivo/débito suma; crédito/TDC baja el adeudo). */
function addChargeContribution(p) {
  const a = acctById(p.accountId);
  if (a && p.status === "pagado") a.balance += a.type === "credito" ? -p.amount : p.amount;
}

function removeChargeContribution(p) {
  const a = acctById(p.accountId);
  if (a && p.status === "pagado") a.balance -= a.type === "credito" ? -p.amount : p.amount;
}

// Snapshot de cobertura de una plantilla sobre un registro de gasto
function coverSnapshot(t) {
  return { coverClientId: t.coverClientId || null, coverAmount: t.coverAmount || 0 };
}

// Marca un gasto pagado/pendiente materializando el registro si era virtual
function setExpensePaid(e, paid, today = new Date().toISOString().slice(0, 10)) {
  if (e.virtual) {
    const t = state.expenseTemplates.find(x => x.id === e.templateId);
    if (!t) return;
    const rec = {
      id: uid(), templateId: t.id, kind: "fijo",
      concept: e.concept, category: t.category, amount: e.amount,
      period: e.period, status: paid ? "pagado" : "pendiente",
      paidDate: paid ? today : "", accountId: t.accountId,
      variantId: e.variantId || null,
      ...coverSnapshot(t),
      notes: "", createdAt: Date.now(),
    };
    if (paid) addExpenseContribution(rec);
    state.expenses.push(rec);
    return;
  }
  if ((e.status === "pagado") === paid) return;
  if (paid) { e.status = "pagado"; if (!e.paidDate) e.paidDate = today; addExpenseContribution(e); }
  else { removeExpenseContribution(e); e.status = "pendiente"; e.paidDate = ""; }
}

// Gastos fijos que "deberían" existir en `period` según su frecuencia, sin registro aún.
// Una plantilla con variantes genera un pendiente por variante.
function virtualExpensePendings(period) {
  return state.expenseTemplates
    .filter(t => t.active && period >= t.startPeriod
      && monthsBetween(t.startPeriod, period) % (t.freq || 1) === 0)
    .flatMap(t => {
      // Registro "legacy" sin variante (anterior a las variantes): cubre el mes completo
      if (t.variants?.length && expenseFor(t.id, period, null)) return [];
      const vars = t.variants?.length ? t.variants : [null];
      return vars
        .filter(v => !expenseFor(t.id, period, v?.id || null))
        .map(v => ({
          id: null, virtual: true, templateId: t.id, kind: "fijo",
          variantId: v?.id || null,
          concept: v ? `${t.name} · ${v.label}` : t.name,
          category: t.category, amount: v ? (v.amount || 0) : t.amount,
          period, status: "pendiente", paidDate: "", accountId: t.accountId,
          coverClientId: t.coverClientId || null, coverAmount: t.coverAmount || 0,
          notes: "",
        }));
    });
}

// Puebla los meses anteriores al actual con los gastos fijos de la plantilla
// (según frecuencia; Luz bimestral solo cae en sus meses). Son registros
// "historico": pagados para las gráficas pero sin mover saldos ni fondos.
function backfillExpenseHistory(now = currentPeriod()) {
  const from = shiftPeriod(now, -5);   // jun–oct cuando el mes actual es nov
  const to = shiftPeriod(now, -1);
  if (from >= to) return false;
  let changed = false;
  for (const t of state.expenseTemplates) {
    if (!t.active || t.backfill !== true) continue;
    const vars = t.variants?.length ? t.variants : [null];
    for (const period of eachPeriod(from, to)) {
      if (monthsBetween(t.startPeriod, period) % (t.freq || 1) !== 0) continue;
      for (const v of vars) {
        const vid = v?.id || null;
        if (expenseFor(t.id, period, vid)) continue;
        state.expenses.push({
          id: uid(), templateId: t.id, kind: "fijo", variantId: vid,
          concept: v ? `${t.name} · ${v.label}` : t.name,
          category: t.category, amount: v ? (v.amount || 0) : (t.amount || 0),
          period, status: "pagado",
          paidDate: `${period}-${String(Math.min(t.payDay || 15, 28)).padStart(2, "0")}`,
          accountId: t.accountId, coverClientId: null, coverAmount: 0,
          historico: true, notes: "", createdAt: Date.now(),
        });
        changed = true;
      }
    }
  }
  if (changed) save();
  return changed;
}

// Mensualidades de meses anteriores: cobros "historico" pagados para las
// gráficas. accountId null → no mueven cuentas; historico → no inflan fondos.
function backfillIncomeHistory(now = currentPeriod()) {
  const from = shiftPeriod(now, -5);
  const to = shiftPeriod(now, -1);
  if (from >= to) return false;
  let changed = false;
  for (const sv of state.services) {
    if (!sv.active || !clientById(sv.clientId)?.active) continue;
    for (const period of eachPeriod(from, to)) {
      if (period < sv.startPeriod) continue;
      if (mensualidadFor(sv.id, period)) continue;
      const amount = expectedAmount(sv, period);
      if (amount <= 0) continue;
      state.charges.push({
        id: uid(), clientId: sv.clientId, serviceId: sv.id, kind: "mensualidad",
        period, concept: `${sv.name} ${periodLabel(period)}`,
        amount, status: "pagado",
        paidDate: `${period}-${String(Math.min(sv.payDay || 10, 28)).padStart(2, "0")}`,
        paidIn: null, accountId: null, historico: true, notes: "", createdAt: Date.now(),
      });
      changed = true;
    }
  }
  if (changed) save();
  return changed;
}

// Registros fijos que quedaron en $0 (placeholders) adoptan el monto actual
// de su plantilla/variante y reajustan el saldo de la cuenta.
function syncZeroAmounts() {
  let changed = false;
  for (const e of state.expenses) {
    if (e.kind !== "fijo" || !e.templateId || e.amount !== 0) continue;
    const t = state.expenseTemplates.find(x => x.id === e.templateId);
    if (!t) continue;
    const v = e.variantId ? t.variants?.find(x => x.id === e.variantId) : null;
    const expected = v ? (v.amount || 0) : (t.amount || 0);
    if (!expected) continue;
    removeExpenseContribution(e);
    e.amount = expected;
    addExpenseContribution(e);
    changed = true;
  }
  if (changed) save();
}

// Los gastos "domiciliados" se pagan solos: materializa como pagados los
// periodos ya vencidos/vigentes que aún no tienen registro.
function settleDomiciliados(now = currentPeriod()) {
  let changed = false;
  const today = new Date().toISOString().slice(0, 10);
  for (const t of state.expenseTemplates) {
    if (!t.active || !t.domiciliado) continue;
    const vars = t.variants?.length ? t.variants : [null];
    for (const period of eachPeriod(t.startPeriod, now)) {
      if (monthsBetween(t.startPeriod, period) % (t.freq || 1) !== 0) continue;
      if (t.variants?.length && expenseFor(t.id, period, null)) continue;
      for (const v of vars) {
        const vid = v?.id || null;
        if (expenseFor(t.id, period, vid)) continue;
        const rec = {
          id: uid(), templateId: t.id, kind: "fijo",
          concept: v ? `${t.name} · ${v.label}` : t.name,
          category: t.category, amount: v ? (v.amount || 0) : t.amount,
          period, status: "pagado",
          paidDate: period === now ? today : `${period}-${String(Math.min(t.payDay || 28, 28)).padStart(2, "0")}`,
          accountId: t.accountId, variantId: vid, ...coverSnapshot(t),
          notes: "", createdAt: Date.now(),
        };
        addExpenseContribution(rec);
        state.expenses.push(rec);
        changed = true;
      }
    }
  }
  if (changed) save();
  return changed;
}

/* ---------- Render raíz ---------- */

const view = document.getElementById("view");

function render() {
  document.querySelectorAll(".tab").forEach(t => t.classList.toggle("active", t.dataset.tab === ui.tab));
  backfillExpenseHistory();
  backfillIncomeHistory();
  if (ui.tab === "clientes") renderClientes();
  else if (ui.tab === "gastos") renderGastos();
  else if (ui.tab === "graficas") renderGraficas();
  else renderMensualidades();
}

/* ---------- Vista: Mensualidades (matriz servicio × mes) ---------- */

function renderMensualidades() {
  const now = currentPeriod();
  const qs = ui.qStart;
  const qEnd = shiftPeriod(qs, 2);
  const cols = [qs, shiftPeriod(qs, 1), qEnd];
  const colIndex = Object.fromEntries(cols.map((p, i) => [p, i]));
  // Mes seleccionado para tarjetas: vigente por defecto dentro del trimestre visible
  if (!ui.selMonth || ui.selMonth < qs || ui.selMonth > qEnd) {
    ui.selMonth = (now >= qs && now <= qEnd) ? now : qs;
  }

  const services = state.services.filter(sv => sv.active && clientById(sv.clientId)?.active);
  // Cargos del trimestre: pagados en su mes; pendientes de CUALQUIER mes pasado ruedan al vigente
  // Cargos visibles: su celda (mes de cobro / vigente / propio) debe caer en ESTE trimestre
  const cargosQ = state.charges.filter(p => {
    if (p.kind !== "cargo") return false;
    const st = effectiveStatus(p);
    const show = st === "pagado" ? (p.paidIn || p.period) : (p.period <= now ? now : p.period);
    return (show >= qs && show <= qEnd) || (st !== "pagado" && p.period >= qs && p.period <= qEnd);
  }).sort((a, b) => a.period.localeCompare(b.period));

  const monthTotals = Array(3).fill(0);

  // Construye filas con sus métricas para poder ordenarlas.
  // Cada celda pendiente muestra la DEUDA ACUMULADA de la fila (rojo si arrastra meses vencidos).
  const svcRows = services.map(sv => {
    const c = clientById(sv.clientId);
    let rowTotal = 0, debt = 0, overdue = 0;
    // Deuda de meses anteriores al trimestre visible (no se pinta pero sí cuenta)
    for (const per of eachPeriod(sv.startPeriod, shiftPeriod(qs, -1))) {
      const ch = mensualidadFor(sv.id, per);
      if (ch && ch.status === "pagado") continue;
      debt += ch ? ch.amount : expectedAmount(sv, per);
      if (per < now) overdue = debt;
    }
    const cells = cols.map(period => {
      if (period < sv.startPeriod) return `<td class="inactive">·</td>`;
      const ch = mensualidadFor(sv.id, period);
      if (ch && effectiveStatus(ch) === "pagado") {
        const adv = ch.paidIn && ch.paidIn !== ch.period;
        const ci = colIndex[ch.paidIn || ch.period];
        if (ci !== undefined) { monthTotals[ci] += ch.amount; rowTotal += ch.amount; }
        const tip = adv ? `Cobrado en ${periodLabel(ch.paidIn)}` : "Pagado";
        return `<td class="cell"><span class="matrix-cell pagado${adv ? " anticipado" : ""} clickable" data-cell="${sv.id}|${period}" title="${tip} · ${fmt(ch.amount)}">${fmt(ch.amount)}</span></td>`;
      }
      // Pendiente (real o esperada): monto fijo del mes; el arrastre solo se indica en el tooltip
      const amt = ch ? ch.amount : expectedAmount(sv, period);
      const carry = debt;
      debt += amt;
      if (period < now) overdue = debt;
      const cls = period < now ? "vencido" : (period > now ? "pendiente futura" : "pendiente");
      const drag = carry > 0 ? ` · arrastra ${fmt(carry)}` : "";
      const tip = ch ? `${STATUS_LABEL[ch.status === "pendiente" && period < now ? "vencido" : ch.status]}${drag}`
        : `Esperada${drag} · clic para registrar como pagado`;
      return `<td class="cell"><span class="matrix-cell ${cls} clickable" data-cell="${sv.id}|${period}" title="${tip}">${fmt(amt)}</span></td>`;
    }).join("");
    // Fecha de cobro del mes seleccionado: real si ya está pagado; si no, el día esperado (payDay)
    let sd = "";
    if (ui.selMonth && ui.selMonth >= sv.startPeriod) {
      const ch = mensualidadFor(sv.id, ui.selMonth);
      sd = ch && effectiveStatus(ch) === "pagado"
        ? (ch.paidDate || `${ch.paidIn || ch.period}-15`)
        : `${ui.selMonth}-${String(Math.min(sv.payDay || 10, 28)).padStart(2, "0")}`;
    }
    return { sv, c, rowTotal, rowPend: debt, cells, sd };
  });


  // Tarjetas: rango elegido (mes seleccionado / trimestre / semestre)
  const rStart = ui.cardRange === 1 ? ui.selMonth : qs;
  const rEnd = ui.cardRange === 1 ? ui.selMonth : shiftPeriod(qs, (ui.cardRange || 3) - 1);
  const inR = p => p >= rStart && p <= rEnd;
  const rangeLabel = ui.cardRange === 1 ? periodLabel(ui.selMonth)
    : ui.cardRange === 6 ? `${periodLabel(qs)} – ${periodLabel(rEnd)}`
    : quarterLabel(qs);
  const esperado = state.charges.concat(virtualPendings(rEnd));
  const cobradoQ = state.charges.filter(p => p.status === "pagado" && inR(p.paidIn || p.period)).reduce((s, p) => s + p.amount, 0);
  const adeudos = esperado.filter(p => p.status === "pendiente" && p.period < rStart);
  const adeudosTot = adeudos.reduce((s, p) => s + p.amount, 0);

  // Filas de cargos únicos: pagado -> su mes de cobro; pendiente -> su mes, o rueda al vigente si ya venció
  const cargoObjs = cargosQ.map(p => {
    const c = clientById(p.clientId);
    const st = effectiveStatus(p);
    // Pendiente vencido: se muestra en el MES VIGENTE real (no en trimestres futuros)
    const colPeriod = st === "pagado" ? (p.paidIn || p.period)
      : (p.period <= now ? now : p.period);
    if (st === "pagado") {
      const ci = colIndex[colPeriod];
      if (ci !== undefined) monthTotals[ci] += p.amount;
    }
    const cells = cols.map(period => {
      // Origen de la deuda: se queda marcado tenue en su mes cuando rueda al vigente
      if (st !== "pagado" && period === p.period && period !== colPeriod) {
        return `<td class="cell"><span class="matrix-cell pendiente origen" data-cargo-cell="${p.id}" title="Deuda iniciada en ${periodLabel(p.period)} · ${fmt(p.amount)}">${fmt(p.amount)}</span></td>`;
      }
      if (period !== colPeriod) return `<td class="inactive">·</td>`;
      const cls = st === "pagado" ? "pagado" : st === "vencido" ? "vencido" : (colPeriod > now ? "pendiente futura" : "pendiente");
      const tip = `${STATUS_LABEL[st]} · ${fmt(p.amount)}${p.period !== colPeriod ? " · de " + periodLabel(p.period) : ""}`;
      return `<td class="cell"><span class="matrix-cell ${cls} clickable" data-cargo-cell="${p.id}" title="${tip}">${fmt(p.amount)}</span></td>`;
    }).join("");
    // Fecha de cobro del cargo: real si pagado; si no, fin del mes en que se muestra
    const sd = st === "pagado" ? (p.paidDate || `${p.paidIn || p.period}-15`)
      : `${colPeriod}-25`;
    return { p, c, st, sd, html: `<tr><td class="client-col">${c ? clientTag(c, "ct-cargo") : ""} <strong>${esc(p.concept || "Cargo único")}</strong>
      <div class="muted" style="font-size:11px">cargo único · ${periodLabel(p.period)}</div></td>
      <td class="qarrow"></td>${cells}<td class="qarrow"></td></tr>` };
  });

  // Filas unificadas (mensualidades + cargos) con orden por encabezado:
  // nombre A→Z/Z→A, por empresa, por tipo, cobrados arriba, deudores arriba
  const displayRows = [
    ...svcRows.map(r => ({ kind: "mensualidad", cn: r.c?.name || "", nm: r.sv.name, sd: r.sd,
      rowTotal: r.rowTotal, rowPend: r.rowPend,
      html: `<tr><td class="client-col">${r.c ? clientTag(r.c, "ct-mens") : ""} <strong>${esc(r.sv.name)}</strong></td>
        <td class="qarrow"></td>${r.cells}<td class="qarrow"></td></tr>` })),
    ...cargoObjs.map(o => ({ kind: "cargo", cn: o.c?.name || "", nm: o.p.concept || "Cargo único", sd: o.sd,
      rowTotal: o.st === "pagado" ? o.p.amount : 0, rowPend: o.st === "pagado" ? 0 : o.p.amount, html: o.html })),
  ];
  const byName = (a, b) => a.nm.localeCompare(b.nm, "es");
  const mFirst = (a, b) => a.kind === b.kind ? byName(a, b) : a.kind === "mensualidad" ? -1 : 1;
  if (ui.sort === "name-asc") displayRows.sort(byName);
  else if (ui.sort === "name-desc") displayRows.sort((a, b) => b.nm.localeCompare(a.nm, "es"));
  else if (ui.sort === "empresa") displayRows.sort((a, b) => a.cn.localeCompare(b.cn, "es") || mFirst(a, b));
  else if (ui.sort === "tipo") displayRows.sort(mFirst);
  else if (ui.sort === "paid") displayRows.sort((a, b) => b.rowTotal - a.rowTotal);
  else if (ui.sort === "pend") displayRows.sort((a, b) => b.rowPend - a.rowPend);
  else if (ui.sort === "fecha" || ui.sort === "fecha-desc") {
    const sgn = ui.sort === "fecha" ? 1 : -1;
    displayRows.sort((a, b) => {
      const ea = a.sd ? 0 : 1, eb = b.sd ? 0 : 1;
      if (ea !== eb) return ea - eb;
      return ((a.sd || "").localeCompare(b.sd || "") * sgn) || byName(a, b);
    });
  }
  const rows = displayRows.map(r => r.html).join("");

  // Pie: "Por cobrar" por columna = lo que le toca a ESE mes (el arrastre ya se ve en las celdas rojas).
  const esperadoQ = state.charges.concat(virtualPendings(qEnd));
  const pendFoot = cols.map(col => esperadoQ.filter(p => p.status === "pendiente" && p.period === col).reduce((s, p) => s + p.amount, 0));
  const porCobrarQ = esperado.filter(p => p.status === "pendiente" && inR(p.period)).reduce((s, p) => s + p.amount, 0);

  // FLIP: capturar posición del badge antes de re-render para animarlo al nuevo mes
  const prevBadgeEl = view.querySelector(".month-badge");
  const prevBadgeRect = prevBadgeEl ? prevBadgeEl.getBoundingClientRect() : null;

  view.innerHTML = `
    <div class="toolbar">
      <button class="btn btn-ghost btn-small" id="year-prev">← ${yearOf(qs) - 1}</button>
      <strong>${quarterLabel(qs)}</strong>
      <button class="btn btn-ghost btn-small" id="year-next">${yearOf(qs) + 1} →</button>
      ${qs !== quarterStart() ? `<button class="btn btn-ghost btn-small" id="q-today">Ir a ${quarterLabel(quarterStart())}</button>` : ""}
      <span class="spacer"></span>
      <span class="muted">Clic: pagado ↔ pendiente · <strong>Doble clic:</strong> editar / eliminar</span>
    </div>
    <div class="range-switch"><span class="muted" style="font-size:12px">Tarjetas:</span>
      ${[1, 3, 6].map(n => `<button class="btn btn-ghost btn-small range-btn${ui.cardRange === n ? " active" : ""}" data-range="${n}">${n === 1 ? "Mes" : n === 3 ? "Trimestre" : "6 meses"}</button>`).join("")}
    </div>
    <div class="cards">
      <div class="card green"><div class="label">Cobrado · ${rangeLabel}</div><div class="value">${fmt(cobradoQ)}</div></div>
      <div class="card amber"><div class="label">Por cobrar · ${rangeLabel}</div><div class="value">${fmt(porCobrarQ)}</div></div>
      <div class="card red"><div class="label">Adeudos anteriores</div><div class="value">${fmt(adeudosTot)}</div><div class="hint">${adeudos.length} adeudo(s) arrastrado(s)</div></div>
    </div>
    <div class="table-wrap"><table class="matrix">
      <thead><tr><th class="client-col sortable" id="sort-name"      title="Ordenar: nombre / empresa / tipo / deudores / cobrados / fecha">Servicio / cargo ${{ "name-asc": "▲", "name-desc": "▼", empresa: "· empresa", tipo: "· tipo", pend: "· deudores", paid: "· cobrados", fecha: `· fecha ${MONTHS[monthOf(ui.sortMonth || qs) - 1]} ▲`, "fecha-desc": `· fecha ${MONTHS[monthOf(ui.sortMonth || qs) - 1]} ▼` }[ui.sort] || ""}</th><th class="qnav"><button class="btn btn-ghost q-arrow" id="q-prev" title="Trimestre anterior">‹</button></th>${cols.map(p => `<th class="month-th${p < now ? " past" : ""}" data-month="${p}" style="text-align:center" title="Ver tarjetas de ${periodLabel(p)}">${MONTHS[monthOf(p) - 1]}${ui.cardRange === 1 && p === ui.selMonth ? `<span class="month-badge"></span>` : ""}</th>`).join("")}<th class="qnav"><button class="btn btn-ghost q-arrow" id="q-next" title="Siguiente trimestre">›</button></th></tr></thead>
      <tbody>${rows || `<tr><td colspan="6" class="empty-state">Sin servicios ni cargos.</td></tr>`}</tbody>
      <tfoot>
        <tr class="foot-cob"><td class="client-col"><strong>Cobrado</strong></td><td class="qarrow"></td>${monthTotals.map((t, i) => `<td class="cell foot-val${ui.cardRange === 1 && cols[i] === ui.selMonth ? " sel" : ""}">${t ? fmt(t) : ""}</td>`).join("")}<td class="qarrow"></td></tr>
        <tr class="foot-pen"><td class="client-col"><strong>Por cobrar</strong></td><td class="qarrow"></td>${pendFoot.map((t, i) => `<td class="cell foot-val${ui.cardRange === 1 && cols[i] === ui.selMonth ? " sel" : ""}">${t ? fmt(t) : ""}</td>`).join("")}<td class="qarrow"></td></tr>
      </tfoot>
    </table></div>
  `;

  document.getElementById("q-prev").onclick = () => { ui.qStart = shiftPeriod(qs, -3); render(); };
  document.getElementById("q-next").onclick = () => { ui.qStart = shiftPeriod(qs, 3); render(); };
  document.getElementById("year-prev").onclick = () => { ui.qStart = shiftPeriod(qs, -12); render(); };
  document.getElementById("year-next").onclick = () => { ui.qStart = shiftPeriod(qs, 12); render(); };
  document.getElementById("q-today")?.addEventListener("click", () => { ui.qStart = quarterStart(); render(); });
  // Animar el badge desde su posición anterior hacia el mes elegido
  const newBadgeEl = view.querySelector(".month-badge");
  if (prevBadgeRect && newBadgeEl) {
    const r = newBadgeEl.getBoundingClientRect();
    const dx = prevBadgeRect.left - r.left;
    if (Math.abs(dx) > 1) newBadgeEl.animate(
      [{ transform: `translateX(${dx}px)` }, { transform: "none" }],
      { duration: 320, easing: "cubic-bezier(.22,.9,.3,1)" }
    );
  }

  // Clic en el encabezado de cualquier mes -> tarjetas de ese mes + orden por fecha de cobro
  // (repetir clic en el mismo mes alterna ascendente/descendente)
  view.querySelectorAll(".month-th").forEach(th => th.onclick = () => {
    const m = th.dataset.month;
    ui.selMonth = m;
    ui.cardRange = 1;
    if (ui.sortMonth === m && ui.sort === "fecha-desc") ui.sort = "fecha";
    else if (ui.sortMonth === m && ui.sort === "fecha") ui.sort = "fecha-desc";
    else ui.sort = "fecha";
    ui.sortMonth = m;
    render();
  });

  view.querySelectorAll(".range-btn").forEach(b => b.onclick = () => { ui.cardRange = +b.dataset.range; render(); });
  // Orden: clic en "Servicio / cargo" cicla A→Z / Z→A / empresa / tipo / deudores / cobrados / normal
  const SORT_CYCLE = { "name-asc": "name-desc", "name-desc": "empresa", empresa: "tipo", tipo: "pend", pend: "paid", paid: null };
  document.getElementById("sort-name").onclick = () => {
    ui.sort = SORT_CYCLE[ui.sort] ?? "name-asc";
    render();
  };

  let clickTimer = null;
  view.querySelectorAll("[data-cell]").forEach(el => {
    el.onclick = () => {
      const [sid, period] = el.dataset.cell.split("|");
      clearTimeout(clickTimer);
      clickTimer = setTimeout(() => cycleMensualidad(sid, period), 260);
    };
    el.ondblclick = () => {
      clearTimeout(clickTimer);
      const [sid, period] = el.dataset.cell.split("|");
      editMensualidad(sid, period);
    };
  });
  view.querySelectorAll("[data-cargo-cell]").forEach(el => {
    const find = () => state.charges.find(x => x.id === el.dataset.cargoCell);
    el.onclick = () => {
      clearTimeout(clickTimer);
      clickTimer = setTimeout(() => {
        const ch = find();
        if (ch) { toggleStatus(ch); save(); render(); }
      }, 260);
    };
    el.ondblclick = () => {
      clearTimeout(clickTimer);
      const ch = find();
      if (ch) openPaymentModal(ch);
    };
  });
}

function editMensualidad(serviceId, period) {
  const sv = serviceById(serviceId);
  if (!sv) return;
  const ch = mensualidadFor(serviceId, period);
  if (ch) openPaymentModal(ch);
  else openPaymentModal(null, { clientId: sv.clientId, serviceId, period, kind: "mensualidad", amount: expectedAmount(sv, period) });
}

function cycleMensualidad(serviceId, period) {
  const sv = serviceById(serviceId);
  if (!sv) return;
  const existing = mensualidadFor(serviceId, period);
  if (!existing) {
    state.charges.push({
      id: uid(), clientId: sv.clientId, serviceId, kind: "mensualidad", period,
      concept: `${sv.name} ${periodLabel(period)}`,
      amount: expectedAmount(sv, period),
      status: "pagado",
      paidDate: new Date().toISOString().slice(0, 10),
      notes: "", createdAt: Date.now(),
    });
  } else {
    // Alterna pagado <-> pendiente conservando el monto registrado.
    // Para vaciar la celda: doble clic -> Eliminar.
    toggleStatus(existing);
  }
  save();
  render();
}

function toggleStatus(p) {
  if (p.status === "pagado") {
    removeChargeContribution(p);
    p.status = "pendiente";
    p.paidDate = "";
    p.paidIn = null;
  } else {
    p.status = "pagado";
    if (!p.paidDate) p.paidDate = new Date().toISOString().slice(0, 10);
    addChargeContribution(p);
  }
}

/* ---------- Vista: Clientes ---------- */

function renderClientes() {
  view.innerHTML = `
    <div class="toolbar"><strong>Alta de cliente</strong></div>
    <form id="client-form" class="toolbar" style="align-items:flex-end">
      <label class="muted" style="font-size:12px">Nombre<br><input type="text" id="c-name" required placeholder="Nombre del cliente"></label>
      <label class="muted" style="font-size:12px">Notas<br><input type="text" id="c-notes" placeholder="Opcional" style="width:220px"></label>
      <button type="submit" class="btn btn-primary">Agregar</button>
    </form>

    <div class="section-title">Clientes y sus servicios mensuales</div>
    ${state.clients.map(c => {
      const svcs = state.services.filter(s => s.clientId === c.id);
      const cargosPend = state.charges.filter(p => p.clientId === c.id && p.kind === "cargo" && p.status === "pendiente")
        .sort((a, b) => a.period.localeCompare(b.period));
      const pendiente = state.charges.filter(p => p.clientId === c.id && p.status === "pendiente").reduce((s, p) => s + p.amount, 0);
      return `<div class="panel">
        <div class="panel-head">
          ${clientTag(c)}
          <input type="text" value="${esc(c.notes || "")}" data-client-field="notes" data-cid="${c.id}" placeholder="Notas…" style="flex:1;min-width:160px">
          <span class="muted">Por cobrar: <strong>${fmt(pendiente)}</strong></span>
          <label class="muted" style="display:flex;align-items:center;gap:6px">Activo <input type="checkbox" ${c.active ? "checked" : ""} data-client-field="active" data-cid="${c.id}"></label>
          <button class="btn btn-danger btn-small" data-del-client="${c.id}">Eliminar</button>
        </div>
        <table>
          <thead><tr><th>Servicio mensual</th><th>Monto</th><th>Día de pago</th><th>Desde</th><th>Activo</th><th></th></tr></thead>
          <tbody>
            ${svcs.map(sv => `<tr>
              <td><input type="text" value="${esc(sv.name)}" data-svc-field="name" data-sid="${sv.id}" style="width:220px"></td>
              <td><input type="number" min="0" step="0.01" value="${sv.amount}" data-svc-field="amount" data-sid="${sv.id}" style="width:110px"></td>
              <td><input type="number" min="1" max="31" value="${sv.payDay || ""}" data-svc-field="payDay" data-sid="${sv.id}" style="width:64px"></td>
              <td><input type="month" value="${sv.startPeriod}" data-svc-field="startPeriod" data-sid="${sv.id}"></td>
              <td><input type="checkbox" ${sv.active ? "checked" : ""} data-svc-field="active" data-sid="${sv.id}"></td>
              <td style="white-space:nowrap"><button class="btn btn-ghost btn-small" data-conv-svc="${sv.id}" title="Convertir a pago único (deja de repetirse)">→ único</button>
              <button class="btn btn-danger btn-small" data-del-svc="${sv.id}">Quitar</button></td>
            </tr>`).join("")}
            <tr>
              <td><input type="text" id="ns-name-${c.id}" placeholder="+ nuevo cobro o servicio (ej. Manejo de redes)" style="width:220px"></td>
              <td><input type="number" id="ns-amount-${c.id}" min="0" step="0.01" placeholder="0" style="width:110px"></td>
              <td><input type="number" id="ns-day-${c.id}" min="1" max="31" placeholder="10" style="width:64px"></td>
              <td><input type="month" id="ns-start-${c.id}" value="${currentPeriod()}"></td>
              <td><label class="muted" style="display:flex;align-items:center;gap:5px;font-size:11px;white-space:nowrap" title="Marcado: pago único. Sin marcar: mensualidad"><input type="checkbox" id="ns-unico-${c.id}"> pago único</label></td>
              <td><button class="btn btn-ghost btn-small" data-add-svc="${c.id}">Agregar</button></td>
            </tr>
          </tbody>
        </table>
        ${cargosPend.length ? `<div class="cargo-list"><span class="muted" style="font-size:11px">CARGOS PENDIENTES (clic para editar)</span>
          ${cargosPend.map(p => `<button class="cargo-chip" data-edit-cargo="${p.id}" title="${STATUS_LABEL[effectiveStatus(p)]} · clic para editar">
            ${esc(p.concept || "Cargo único")} · ${periodLabel(p.period)} · <strong>${fmt(p.amount)}</strong></button>`).join("")}
        </div>` : ""}
      </div>`;
    }).join("")}
  `;

  document.getElementById("client-form").onsubmit = e => {
    e.preventDefault();
    const name = document.getElementById("c-name").value.trim();
    if (!name) return;
    state.clients.push({
      id: uid(), name,
      color: PALETTE[state.clients.length % PALETTE.length],
      notes: document.getElementById("c-notes").value.trim(),
      active: true,
    });
    save(); render();
  };

  view.querySelectorAll("[data-client-field]").forEach(el => {
    el.onchange = () => {
      const c = clientById(el.dataset.cid);
      if (!c) return;
      const f = el.dataset.clientField;
      if (f === "active") c.active = el.checked;
      else c[f] = el.value;
      save(); render();
    };
  });

  view.querySelectorAll("[data-svc-field]").forEach(el => {
    el.onchange = () => {
      const sv = serviceById(el.dataset.sid);
      if (!sv) return;
      const f = el.dataset.svcField;
      if (f === "active") sv.active = el.checked;
      else if (f === "amount") sv.amount = parseFloat(el.value) || 0;
      else if (f === "payDay") sv.payDay = parseInt(el.value, 10) || null;
      else sv[f] = el.value;
      save(); render();
    };
  });

  view.querySelectorAll("[data-add-svc]").forEach(el => {
    el.onclick = () => {
      const cid = el.dataset.addSvc;
      const nameEl = document.getElementById(`ns-name-${cid}`);
      const name = nameEl.value.trim();
      if (!name) { nameEl.focus(); return; }
      const amount = parseFloat(document.getElementById(`ns-amount-${cid}`).value) || 0;
      const period = document.getElementById(`ns-start-${cid}`).value || currentPeriod();
      if (document.getElementById(`ns-unico-${cid}`).checked) {
        // Pago único: cargo de una sola vez en el periodo elegido
        state.charges.push({
          id: uid(), clientId: cid, serviceId: null, kind: "cargo", period,
          concept: name, amount, status: "pendiente", paidDate: "", notes: "", createdAt: Date.now(),
        });
      } else {
        // Mensualidad: servicio que se repite desde el periodo elegido
        state.services.push({
          id: uid(), clientId: cid, name, amount,
          payDay: parseInt(document.getElementById(`ns-day-${cid}`).value, 10) || null,
          startPeriod: period, active: true,
        });
      }
      save(); render();
    };
  });

  // Convertir servicio mensual -> cargo único: pagados pasan a historial, se crea UN solo pendiente
  view.querySelectorAll("[data-conv-svc]").forEach(el => {
    el.onclick = () => {
      const sv = serviceById(el.dataset.convSvc);
      if (!sv) return;
      if (!confirm(`Convertir "${sv.name}" en pago único? Dejará de repetirse cada mes.`)) return;
      const now = currentPeriod();
      // cobros pagados quedan como cargos históricos visibles en su mes
      state.charges.forEach(p => { if (p.serviceId === sv.id && p.status === "pagado") p.kind = "cargo"; });
      // pendientes/esperados se borran y se reemplazan por un solo cargo en el primer mes sin pagar
      state.charges = state.charges.filter(p => !(p.serviceId === sv.id && p.status !== "pagado"));
      const firstUnpaid = eachPeriod(sv.startPeriod, now).find(per =>
        !state.charges.some(p => p.clientId === sv.clientId && p.concept === sv.name && p.period === per && p.status === "pagado")
        && !state.charges.some(p => p.serviceId === sv.id && p.period === per));
      const period = firstUnpaid || now;
      state.charges.push({
        id: uid(), clientId: sv.clientId, serviceId: null, kind: "cargo", period,
        concept: sv.name, amount: expectedAmount(sv, period),
        status: "pendiente", paidDate: "", notes: "", createdAt: Date.now(),
      });
      state.services = state.services.filter(s => s.id !== sv.id);
      save(); render();
    };
  });

  view.querySelectorAll("[data-del-svc]").forEach(el => {
    el.onclick = () => {
      const sv = serviceById(el.dataset.delSvc);
      if (!sv) return;
      const n = state.charges.filter(p => p.serviceId === sv.id).length;
      if (!confirm(`¿Quitar "${sv.name}"${n ? ` y sus ${n} cobro(s)` : ""}?`)) return;
      state.charges.filter(p => p.serviceId === sv.id).forEach(removeChargeContribution);
      state.services = state.services.filter(s => s.id !== sv.id);
      state.charges = state.charges.filter(p => p.serviceId !== sv.id);
      save(); render();
    };
  });

  view.querySelectorAll("[data-edit-cargo]").forEach(el => {
    el.onclick = () => {
      const p = state.charges.find(x => x.id === el.dataset.editCargo);
      if (p) openPaymentModal(p);
    };
  });


  view.querySelectorAll("[data-del-client]").forEach(el => {
    el.onclick = () => {
      const c = clientById(el.dataset.delClient);
      if (!c) return;
      const n = state.charges.filter(p => p.clientId === c.id).length;
      if (!confirm(`¿Eliminar a ${c.name}, sus servicios y ${n} cobro(s)?`)) return;
      state.charges.filter(p => p.clientId === c.id).forEach(removeChargeContribution);
      state.clients = state.clients.filter(x => x.id !== c.id);
      state.services = state.services.filter(s => s.clientId !== c.id);
      state.charges = state.charges.filter(p => p.clientId !== c.id);
      save(); render();
    };
  });
}

/* ---------- Vista: Gastos ---------- */

function acctCardClass(a) {
  if (a.type === "credito") return "red";          // TDC: saldo = adeudo
  return a.balance < 0 ? "red" : "green";
}

function renderGastos() {
  const now = currentPeriod();
  settleDomiciliados(now);
  syncZeroAmounts();
  const m = /^\d{4}-\d{2}$/.test(ui.expMonth || "") ? ui.expMonth : now;
  ui.expMonth = m;
  const monthName = periodLabel(m);

  const accounts = state.accounts.filter(a => a.active !== false);
  const templates = state.expenseTemplates.filter(t => t.active !== false);
  // Fondos: clientes usados como cobertura en la plantilla
  const fundClients = [...new Set(templates.map(t => t.coverClientId).filter(Boolean))]
    .map(clientById).filter(Boolean);
  const monthRecords = state.expenses.filter(e => e.period === m)
    .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));

  const gastado = monthRecords.filter(e => e.status === "pagado").reduce((s, e) => s + e.amount, 0);
  const porPagar = monthRecords.filter(e => e.status !== "pagado").reduce((s, e) => s + e.amount, 0)
    + virtualExpensePendings(m).filter(v => v.period === m).reduce((s, v) => s + v.amount, 0);

  // Etiqueta de origen del pago: fondo del cliente y/o cuenta
  const sourceLabel = e => {
    const covered = expenseFundedPart(e);
    const rest = e.amount - covered;
    const parts = [];
    if (covered > 0) {
      const cn = clientById(e.coverClientId)?.name || "cliente";
      parts.push(rest > 0 ? `${cn} ${fmt(covered)}` : cn);
    }
    if (rest > 0) parts.push(acctById(e.accountId)?.name || "—");
    return parts.join(" + ") || "—";
  };

  // Filas del mes: plantilla fija (real o virtual, una por variante) + eventuales del mes
  const vMap = new Map(virtualExpensePendings(m).map(v => [`${v.templateId}|${v.variantId || ""}`, v]));
  const fixedRows = templates.flatMap(t => {
    const hasVars = t.variants?.length > 0;
    const legacy = hasVars ? expenseFor(t.id, m, null) : null;
    // Registro viejo sin variante: cubre el mes completo, no se generan variantes
    const entries = legacy ? [{ vid: null, rec: legacy }]
      : (hasVars ? t.variants.map(v => ({ vid: v.id })) : [{ vid: null }]);
    return entries.map(({ vid, rec: pre }) => {
      const rec = pre || expenseFor(t.id, m, vid);
      const e = rec || vMap.get(`${t.id}|${vid || ""}`);
      if (!e) return null;
      const st = effectiveStatus(e);
      const pill = `<span class="pill ${st} clickable" data-exp="${e.virtual ? `V:${t.id}|${m}|${vid || ""}` : e.id}">${STATUS_LABEL[st]}</span>`;
      return `<tr>
        <td><strong>${esc(e.concept)}</strong> <span class="muted" style="font-size:11px">· fijo${t.domiciliado ? " · domiciliado" : ""}</span></td>
        <td class="muted">${esc(e.category || "—")}</td>
        <td>${esc(sourceLabel(e))}</td>
        <td class="num">${fmt(e.amount)}</td>
        <td>${pill}</td>
        <td style="white-space:nowrap">
          ${rec ? `<button class="btn btn-ghost btn-small" data-exp-edit="${rec.id}">Editar</button>
          <button class="btn btn-danger btn-small" data-exp-del="${rec.id}">Quitar</button>` : ""}
        </td>
      </tr>`;
    });
  }).filter(Boolean).join("");

  const eventRows = monthRecords.filter(e => e.kind === "eventual").map(e => {
    const st = effectiveStatus(e);
    return `<tr>
      <td><strong>${esc(e.concept)}</strong> <span class="muted" style="font-size:11px">· eventual</span></td>
      <td class="muted">${esc(e.category || "—")}</td>
      <td>${esc(sourceLabel(e))}</td>
      <td class="num">${fmt(e.amount)}</td>
      <td><span class="pill ${st} clickable" data-exp="${e.id}">${STATUS_LABEL[st]}</span></td>
      <td style="white-space:nowrap">
        <button class="btn btn-ghost btn-small" data-exp-edit="${e.id}">Editar</button>
        <button class="btn btn-danger btn-small" data-exp-del="${e.id}">Quitar</button>
      </td>
    </tr>`;
  }).join("");

  view.innerHTML = `
    <div class="toolbar">
      <button class="btn btn-ghost btn-small" id="exp-prev">← ${MONTHS[monthOf(shiftPeriod(m, -1)) - 1]}</button>
      <strong>${monthName}</strong>
      <button class="btn btn-ghost btn-small" id="exp-next">${MONTHS[monthOf(shiftPeriod(m, 1)) - 1]} →</button>
      ${m !== now ? `<button class="btn btn-ghost btn-small" id="exp-today">Ir a ${periodLabel(now)}</button>` : ""}
      <span class="spacer"></span>
      <span class="muted">Clic en el estatus: pagado ↔ pendiente · TDC suma al adeudo</span>
    </div>

    <div class="cards">
      ${accounts.map(a => `<div class="card ${acctCardClass(a)}">
        <div class="label">${esc(a.name)} · ${ACCT_TYPES[a.type] || a.type}</div>
        <div class="value"><input type="number" step="0.01" class="acct-input" data-acct-balance="${a.id}" value="${a.balance}"></div>
        <div class="hint">${a.type === "credito" ? "adeudo actual · edita el saldo base" : "saldo actual · edita el saldo base"}</div>
      </div>`).join("")}
      ${fundClients.map(c => {
        const bal = clientFundBalance(c.id);
        return `<div class="card ${bal < 0 ? "red" : "green"}">
          <div class="label">${esc(c.name)} · fondo de gastos</div>
          <div class="value">${fmt(bal)}</div>
          <div class="hint">cobrado − cubierto por gastos</div>
        </div>`;
      }).join("")}
      <div class="card green"><div class="label">Gastado · ${monthName}</div><div class="value">${fmt(gastado)}</div></div>
      <div class="card amber"><div class="label">Por pagar · ${monthName}</div><div class="value">${fmt(porPagar)}</div></div>
    </div>

    <div class="section-title">Movimientos de ${monthName} (fijos + únicos)</div>
    <div class="table-wrap"><table>
      <thead><tr><th>Gasto</th><th>Categoría</th><th>Cuenta</th><th class="num">Monto</th><th>Estatus</th><th></th></tr></thead>
      <tbody>
        ${fixedRows}${eventRows}
        ${!fixedRows && !eventRows ? `<tr><td colspan="6" class="empty-state">Sin gastos fijos ni eventuales este mes.</td></tr>` : ""}
      </tbody>
      <tfoot><tr>
        <td colspan="3"><strong>Totales</strong></td>
        <td class="num"><strong>${fmt(gastado + porPagar)}</strong></td>
        <td colspan="2" class="muted" style="font-size:12px">pagado ${fmt(gastado)} · pendiente ${fmt(porPagar)}</td>
      </tr></tfoot>
    </table></div>

    <div class="section-title">Agregar gasto (elige partida fija o déjalo libre)</div>
    <form id="exp-event-form" class="toolbar" style="align-items:flex-end">
      <label class="muted" style="font-size:12px">Partida<br><select id="ev-link" style="min-width:190px">
        <option value="">— gasto libre —</option>
        ${templates.flatMap(t => (t.variants?.length ? t.variants : [null])
          .map(v => `<option value="${t.id}|${v?.id || ""}" data-cat="${esc(t.category)}" data-acc="${t.accountId}">${esc(v ? `${t.name} · ${v.label}` : t.name)}</option>`).join("")
        ).join("")}
      </select></label>
      <label class="muted" style="font-size:12px">Concepto<br><input type="text" id="ev-concept" required placeholder="Ej. súper, farmacia, regalo…" style="width:200px"></label>
      <label class="muted" style="font-size:12px">Categoría<br><select id="ev-category">${EXP_CATS.map(c => `<option>${c}</option>`).join("")}</select></label>
      <label class="muted" style="font-size:12px">Monto<br><input type="number" id="ev-amount" min="0" step="0.01" required placeholder="0" style="width:110px"></label>
      <label class="muted" style="font-size:12px">Cuenta<br><select id="ev-account">${accounts.map(a => `<option value="${a.id}">${esc(a.name)}</option>`).join("")}</select></label>
      <label class="muted" style="font-size:12px">Mes<br><input type="month" id="ev-period" value="${m}"></label>
      <label class="muted" style="font-size:12px">Estatus<br><select id="ev-status"><option value="pagado">Pagado</option><option value="pendiente">Pendiente</option></select></label>
      <button type="submit" class="btn btn-primary">Agregar</button>
    </form>

    <div class="section-title">Gastos fijos — plantilla que se repite cada periodo</div>
    <div class="table-wrap"><table>
      <thead><tr><th>Nombre</th><th>Categoría</th><th>Monto</th><th>Cuenta</th><th>Frecuencia</th><th>Día</th><th>Dom.</th><th>Desde</th><th>Fondo</th><th>Cubierto</th><th>Activo</th><th></th></tr></thead>
      <tbody>
        ${state.expenseTemplates.map(t => {
          const hasVars = t.variants?.length > 0;
          const varsSum = hasVars ? t.variants.reduce((s, v) => s + (v.amount || 0), 0) : 0;
          const varRows = hasVars ? t.variants.map(v => `<tr class="variant-row">
            <td></td>
            <td style="padding-left:22px"><input type="text" value="${esc(v.label)}" data-tplv-field="label" data-tid="${t.id}" data-vid="${v.id}" placeholder="variante" style="width:150px"></td>
            <td><input type="number" min="0" step="0.01" value="${v.amount || ""}" data-tplv-field="amount" data-tid="${t.id}" data-vid="${v.id}" style="width:90px"></td>
            <td colspan="8"></td>
            <td><button class="btn btn-danger btn-small" data-del-variant="${t.id}|${v.id}">Quitar</button></td>
          </tr>`).join("") + `<tr><td colspan="12" style="padding:2px 12px">
            <button class="btn btn-ghost btn-small" data-add-variant="${t.id}">+ variante</button>
          </td></tr>` : "";
          return `<tr>
          <td><input type="text" value="${esc(t.name)}" data-tpl-field="name" data-tid="${t.id}" style="width:140px"></td>
          <td><select data-tpl-field="category" data-tid="${t.id}">${EXP_CATS.map(c => `<option${c === t.category ? " selected" : ""}>${c}</option>`).join("")}</select></td>
          <td>${hasVars
            ? `<input type="number" value="${varsSum}" disabled title="Suma de variantes" style="width:90px;background:transparent;border-color:transparent">`
            : `<input type="number" min="0" step="0.01" value="${t.amount}" data-tpl-field="amount" data-tid="${t.id}" style="width:90px">`}</td>
          <td><select data-tpl-field="accountId" data-tid="${t.id}">${state.accounts.map(a => `<option value="${a.id}"${a.id === t.accountId ? " selected" : ""}>${esc(a.name)}</option>`).join("")}</select></td>
          <td><select data-tpl-field="freq" data-tid="${t.id}">${Object.entries(FREQ_LABEL).map(([k, l]) => `<option value="${k}"${(t.freq || 1) == k ? " selected" : ""}>${l}</option>`).join("")}</select></td>
          <td><input type="number" min="1" max="31" value="${t.payDay || ""}" data-tpl-field="payDay" data-tid="${t.id}" style="width:52px"></td>
          <td><input type="checkbox" ${t.domiciliado ? "checked" : ""} data-tpl-field="domiciliado" data-tid="${t.id}" title="Domiciliado: se marca pagado solo al llegar su periodo"></td>
          <td><input type="month" value="${t.startPeriod}" data-tpl-field="startPeriod" data-tid="${t.id}"></td>
          <td><select data-tpl-field="coverClientId" data-tid="${t.id}" title="Cliente cuyos cobros pagados cubren este gasto"><option value="">—</option>${state.clients.map(c => `<option value="${c.id}"${t.coverClientId === c.id ? " selected" : ""}>${esc(c.name)}</option>`).join("")}</select></td>
          <td><input type="number" min="0" step="0.01" value="${t.coverAmount || ""}" data-tpl-field="coverAmount" data-tid="${t.id}" style="width:90px" placeholder="todo" title="Monto cubierto por el fondo (vacío = todo el gasto)"></td>
          <td><input type="checkbox" ${t.active !== false ? "checked" : ""} data-tpl-field="active" data-tid="${t.id}"></td>
          <td><button class="btn btn-danger btn-small" data-del-tpl="${t.id}">Quitar</button></td>
        </tr>${varRows}`;
        }).join("")}
        <tr>
          <td><input type="text" id="nt-name" placeholder="+ nuevo gasto fijo (ej. Agua, Netflix…)" style="width:160px"></td>
          <td><select id="nt-category">${EXP_CATS.map(c => `<option>${c}</option>`).join("")}</select></td>
          <td><input type="number" id="nt-amount" min="0" step="0.01" placeholder="0" style="width:90px"></td>
          <td><select id="nt-account">${state.accounts.map(a => `<option value="${a.id}">${esc(a.name)}</option>`).join("")}</select></td>
          <td></td><td></td><td></td><td></td><td></td><td></td>
          <td></td>
          <td><button class="btn btn-ghost btn-small" id="nt-add">Agregar</button></td>
        </tr>
      </tbody>
    </table></div>

    <div class="section-title">Cuentas</div>
    <div class="table-wrap"><table>
      <thead><tr><th>Nombre</th><th>Tipo</th><th>Saldo (MXN)</th><th>Activo</th><th></th></tr></thead>
      <tbody>
        ${state.accounts.map(a => `<tr>
          <td><input type="text" value="${esc(a.name)}" data-acct-field="name" data-aid="${a.id}" style="width:140px"></td>
          <td><select data-acct-field="type" data-aid="${a.id}">${Object.entries(ACCT_TYPES).map(([k, l]) => `<option value="${k}"${a.type === k ? " selected" : ""}>${l}</option>`).join("")}</select></td>
          <td><input type="number" step="0.01" value="${a.balance}" data-acct-field="balance" data-aid="${a.id}" style="width:130px"></td>
          <td><input type="checkbox" ${a.active !== false ? "checked" : ""} data-acct-field="active" data-aid="${a.id}"></td>
          <td><button class="btn btn-danger btn-small" data-del-acct="${a.id}">Quitar</button></td>
        </tr>`).join("")}
        <tr>
          <td><input type="text" id="na-name" placeholder="+ nueva cuenta" style="width:140px"></td>
          <td><select id="na-type">${Object.entries(ACCT_TYPES).map(([k, l]) => `<option value="${k}">${l}</option>`).join("")}</select></td>
          <td><input type="number" id="na-balance" step="0.01" placeholder="0" style="width:130px"></td>
          <td></td>
          <td><button class="btn btn-ghost btn-small" id="na-add">Agregar</button></td>
        </tr>
      </tbody>
    </table></div>
  `;

  document.getElementById("exp-prev").onclick = () => { ui.expMonth = shiftPeriod(m, -1); render(); };
  document.getElementById("exp-next").onclick = () => { ui.expMonth = shiftPeriod(m, 1); render(); };
  document.getElementById("exp-today")?.addEventListener("click", () => { ui.expMonth = now; render(); });

  // Saldo base de la tarjeta (ajuste manual)
  view.querySelectorAll("[data-acct-balance]").forEach(el => {
    el.onchange = () => {
      const a = acctById(el.dataset.acctBalance);
      if (!a) return;
      a.balance = parseFloat(el.value) || 0;
      save(); render();
    };
  });

  // Clic en estatus: materializa virtuales, alterna reales
  view.querySelectorAll("[data-exp]").forEach(el => {
    el.onclick = () => {
      const key = el.dataset.exp;
      if (key.startsWith("V:")) {
        const [tid, period, vid] = key.slice(2).split("|");
        const t = state.expenseTemplates.find(x => x.id === tid);
        if (!t) return;
        const v = vid ? t.variants?.find(x => x.id === vid) : null;
        const rec = {
          id: uid(), templateId: t.id, kind: "fijo",
          concept: v ? `${t.name} · ${v.label}` : t.name,
          category: t.category, amount: v ? (v.amount || 0) : t.amount,
          period, status: "pagado", paidDate: new Date().toISOString().slice(0, 10),
          accountId: t.accountId, variantId: vid || null, ...coverSnapshot(t),
          notes: "", createdAt: Date.now(),
        };
        addExpenseContribution(rec);
        state.expenses.push(rec);
      } else {
        const e = state.expenses.find(x => x.id === key);
        if (e) setExpensePaid(e, e.status !== "pagado");
      }
      save(); render();
    };
  });

  view.querySelectorAll("[data-exp-edit]").forEach(el => {
    el.onclick = () => {
      const e = state.expenses.find(x => x.id === el.dataset.expEdit);
      if (e) openExpenseModal(e);
    };
  });
  view.querySelectorAll("[data-exp-del]").forEach(el => {
    el.onclick = () => {
      const e = state.expenses.find(x => x.id === el.dataset.expDel);
      if (!e || !confirm(`¿Eliminar el gasto "${e.concept}"?`)) return;
      removeExpenseContribution(e);
      state.expenses = state.expenses.filter(x => x.id !== e.id);
      save(); render();
    };
  });

  // Al elegir partida fija se autollenan categoría/cuenta/concepto
  document.getElementById("ev-link").onchange = e => {
    const opt = e.target.selectedOptions[0];
    if (!opt?.value) return;
    const [tid, vidRaw] = opt.value.split("|");
    const t = state.expenseTemplates.find(x => x.id === tid);
    if (!t) return;
    const v = vidRaw ? t.variants?.find(x => x.id === vidRaw) : null;
    document.getElementById("ev-category").value = t.category;
    document.getElementById("ev-account").value = t.accountId;
    document.getElementById("ev-concept").value = v ? `${t.name} · ${v.label}` : t.name;
  };

  // Alta de gasto: si se eligió partida fija actualiza ESA fila del mes; si no, crea un único
  document.getElementById("exp-event-form").onsubmit = e => {
    e.preventDefault();
    const link = document.getElementById("ev-link").value;
    if (link) {
      const [tid, vidRaw] = link.split("|");
      const vid = vidRaw || null;
      const t = state.expenseTemplates.find(x => x.id === tid);
      if (!t) return;
      const v = vid ? t.variants?.find(x => x.id === vid) : null;
      const period = document.getElementById("ev-period").value || m;
      const amount = parseFloat(document.getElementById("ev-amount").value) || 0;
      const isPaid = document.getElementById("ev-status").value === "pagado";
      const status = isPaid ? "pagado" : "pendiente";
      const accountId = document.getElementById("ev-account").value || t.accountId;
      const concept = v ? `${t.name} · ${v.label}` : t.name;
      const rec = expenseFor(t.id, period, vid);
      if (rec) {
        removeExpenseContribution(rec);
        Object.assign(rec, {
          amount, status, accountId,
          paidDate: isPaid ? (rec.paidDate || new Date().toISOString().slice(0, 10)) : "",
        });
        addExpenseContribution(rec);
      } else {
        const nw = {
          id: uid(), templateId: t.id, kind: "fijo", variantId: vid,
          concept, category: t.category, amount, period, status,
          paidDate: isPaid ? new Date().toISOString().slice(0, 10) : "",
          accountId, ...coverSnapshot(t), notes: "", createdAt: Date.now(),
        };
        addExpenseContribution(nw);
        state.expenses.push(nw);
      }
      save(); render();
      return;
    }
    const rec = {
      id: uid(), templateId: null, kind: "eventual",
      concept: document.getElementById("ev-concept").value.trim() || "Gasto",
      category: document.getElementById("ev-category").value,
      amount: parseFloat(document.getElementById("ev-amount").value) || 0,
      period: document.getElementById("ev-period").value || m,
      status: document.getElementById("ev-status").value,
      paidDate: "", accountId: document.getElementById("ev-account").value,
      notes: "", createdAt: Date.now(),
    };
    if (rec.status === "pagado") {
      rec.paidDate = new Date().toISOString().slice(0, 10);
      addExpenseContribution(rec);
    }
    state.expenses.push(rec);
    save(); render();
  };

  // Edición inline de la plantilla fija
  view.querySelectorAll("[data-tpl-field]").forEach(el => {
    el.onchange = () => {
      const t = state.expenseTemplates.find(x => x.id === el.dataset.tid);
      if (!t) return;
      const f = el.dataset.tplField;
      if (f === "active") t.active = el.checked;
      else if (f === "domiciliado") t.domiciliado = el.checked;
      else if (f === "amount") t.amount = parseFloat(el.value) || 0;
      else if (f === "coverAmount") t.coverAmount = parseFloat(el.value) || 0;
      else if (f === "payDay") t.payDay = parseInt(el.value, 10) || null;
      else if (f === "freq") t.freq = parseInt(el.value, 10) || 1;
      else if (f === "coverClientId") t.coverClientId = el.value || null;
      else t[f] = el.value;
      save(); render();
    };
  });
  // Variantes de plantilla (Apps, líneas de celular, gas…)
  view.querySelectorAll("[data-tplv-field]").forEach(el => {
    el.onchange = () => {
      const t = state.expenseTemplates.find(x => x.id === el.dataset.tid);
      const v = t?.variants?.find(x => x.id === el.dataset.vid);
      if (!v) return;
      const f = el.dataset.tplvField;
      if (f === "amount") v.amount = parseFloat(el.value) || 0;
      else v[f] = el.value;
      save(); render();
    };
  });
  view.querySelectorAll("[data-add-variant]").forEach(el => {
    el.onclick = () => {
      const t = state.expenseTemplates.find(x => x.id === el.dataset.addVariant);
      if (!t) return;
      if (!Array.isArray(t.variants)) t.variants = [];
      t.variants.push({ id: uid(), label: "Nueva", amount: 0 });
      save(); render();
    };
  });
  view.querySelectorAll("[data-del-variant]").forEach(el => {
    el.onclick = () => {
      const [tid, vid] = el.dataset.delVariant.split("|");
      const t = state.expenseTemplates.find(x => x.id === tid);
      const v = t?.variants?.find(x => x.id === vid);
      if (!t || !v) return;
      const n = state.expenses.filter(e => e.templateId === tid && e.variantId === vid).length;
      if (!confirm(`¿Quitar la variante "${v.label}"${n ? ` y sus ${n} registro(s)` : ""}?`)) return;
      t.variants = t.variants.filter(x => x.id !== vid);
      if (!t.variants.length) t.variants = null;
      state.expenses = state.expenses.filter(e => !(e.templateId === tid && e.variantId === vid));
      save(); render();
    };
  });
  document.getElementById("nt-add").onclick = () => {
    const name = document.getElementById("nt-name").value.trim();
    if (!name) { document.getElementById("nt-name").focus(); return; }
    state.expenseTemplates.push({
      id: uid(), name,
      category: document.getElementById("nt-category").value,
      amount: parseFloat(document.getElementById("nt-amount").value) || 0,
      payDay: parseInt(document.getElementById("nt-day").value, 10) || null,
      accountId: document.getElementById("nt-account").value,
      freq: 1, domiciliado: false, coverClientId: null, coverAmount: 0,
      variants: null,
      startPeriod: document.getElementById("nt-start").value || now,
      active: true,
    });
    save(); render();
  };
  view.querySelectorAll("[data-del-tpl]").forEach(el => {
    el.onclick = () => {
      const t = state.expenseTemplates.find(x => x.id === el.dataset.delTpl);
      if (!t) return;
      const n = state.expenses.filter(e => e.templateId === t.id).length;
      if (!confirm(`¿Quitar "${t.name}"${n ? ` y sus ${n} registro(s)` : ""}?`)) return;
      state.expenses = state.expenses.filter(e => e.templateId !== t.id);
      state.expenseTemplates = state.expenseTemplates.filter(x => x.id !== t.id);
      save(); render();
    };
  });

  // Cuentas: edición inline + alta
  view.querySelectorAll("[data-acct-field]").forEach(el => {
    el.onchange = () => {
      const a = acctById(el.dataset.aid);
      if (!a) return;
      const f = el.dataset.acctField;
      if (f === "active") a.active = el.checked;
      else if (f === "balance") a.balance = parseFloat(el.value) || 0;
      else a[f] = el.value;
      save(); render();
    };
  });
  document.getElementById("na-add").onclick = () => {
    const name = document.getElementById("na-name").value.trim();
    if (!name) { document.getElementById("na-name").focus(); return; }
    state.accounts.push({
      id: uid(), name,
      type: document.getElementById("na-type").value,
      balance: parseFloat(document.getElementById("na-balance").value) || 0,
      active: true,
    });
    save(); render();
  };
  view.querySelectorAll("[data-del-acct]").forEach(el => {
    el.onclick = () => {
      const a = acctById(el.dataset.delAcct);
      if (!a) return;
      const used = state.expenses.some(e => e.accountId === a.id) || state.expenseTemplates.some(t => t.accountId === a.id);
      if (!confirm(`¿Quitar la cuenta "${a.name}"${used ? " (hay gastos que la usan)" : ""}?`)) return;
      state.accounts = state.accounts.filter(x => x.id !== a.id);
      save(); render();
    };
  });
}

/* ---------- Vista: Gráficas ---------- */

const CAT_COLORS = ["#6c8cff", "#34d399", "#fbbf24", "#f87171", "#c084fc", "#22d3ee", "#fb923c", "#a3e635", "#f472b6", "#94a3b8"];

function renderGraficas() {
  const now = currentPeriod();
  const n = ui.gRange || 6;
  const months = eachPeriod(shiftPeriod(now, -(n - 1)), now);
  const inRange = p => months.includes(p);

  const cobrado = {}, gastado = {}, porCobrar = {}, esperado = {};
  months.forEach(m => { cobrado[m] = 0; gastado[m] = 0; porCobrar[m] = 0; esperado[m] = 0; });

  state.charges.forEach(p => {
    const key = p.paidIn || p.period;
    if (p.status === "pagado" && inRange(key)) cobrado[key] = (cobrado[key] || 0) + p.amount;
    else if (p.status !== "pagado" && inRange(p.period)) {
      porCobrar[p.period] = (porCobrar[p.period] || 0) + p.amount;
      esperado[p.period] += p.amount;
    }
  });
  // mensualidades esperadas que aún no existen como registro
  virtualPendings(now).forEach(v => {
    if (inRange(v.period)) { porCobrar[v.period] += v.amount; esperado[v.period] += v.amount; }
  });
  state.expenses.forEach(e => {
    if (!inRange(e.period)) return;
    if (e.status === "pagado") gastado[e.period] = (gastado[e.period] || 0) + e.amount;
    else porCobrar[e.period] = (porCobrar[e.period] || 0) + e.amount;
  });
  virtualExpensePendings(now).forEach(v => { if (inRange(v.period)) porCobrar[v.period] += v.amount; });

  const totCob = months.reduce((s, m) => s + cobrado[m], 0);
  const totGas = months.reduce((s, m) => s + gastado[m], 0);
  const totPen = months.reduce((s, m) => s + porCobrar[m], 0);

  // Estimado del mes siguiente (preview tenüe): lo esperado por plantilla/virtual + pendientes de ese mes
  const preview = shiftPeriod(now, 1);
  const estIn = virtualPendings(preview).filter(v => v.period === preview).reduce((s, v) => s + v.amount, 0)
    + state.charges.filter(p => p.status !== "pagado" && p.period === preview).reduce((s, p) => s + p.amount, 0);
  const estOut = virtualExpensePendings(preview).filter(v => v.period === preview).reduce((s, v) => s + v.amount, 0)
    + state.expenses.filter(e => e.status !== "pagado" && e.period === preview).reduce((s, e) => s + e.amount, 0);

  const maxV = Math.max(...months.map(m => Math.max(cobrado[m] + esperado[m], gastado[m])), estIn, estOut, 1);

  // Gastos pagados por categoría en el rango
  const byCat = {};
  state.expenses.forEach(e => {
    if (e.status === "pagado" && inRange(e.period)) {
      const c = e.category || "Otros";
      byCat[c] = (byCat[c] || 0) + e.amount;
    }
  });
  const catEntries = Object.entries(byCat).sort((a, b) => b[1] - a[1]);
  const catTotal = catEntries.reduce((s, [, v]) => s + v, 0) || 1;
  let acc = 0;
  const catSegs = catEntries.map(([c, v], i) => {
    const from = acc / catTotal * 100; acc += v;
    return { c, v, color: CAT_COLORS[i % CAT_COLORS.length], from, to: acc / catTotal * 100 };
  });

  // Cobrado por cliente en el rango
  const byCli = {};
  state.charges.forEach(p => {
    if (p.status === "pagado" && inRange(p.paidIn || p.period)) {
      byCli[p.clientId] = (byCli[p.clientId] || 0) + p.amount;
    }
  });
  const cliEntries = Object.entries(byCli).sort((a, b) => b[1] - a[1]);
  const cliMax = Math.max(...cliEntries.map(([, v]) => v), 1);

  view.innerHTML = `
    <div class="toolbar">
      <strong>Últimos ${n} meses</strong>
      <span class="spacer"></span>
      ${[3, 6, 12].map(k => `<button class="btn btn-ghost btn-small range-btn${n === k ? " active" : ""}" data-grange="${k}">${k} meses</button>`).join("")}
    </div>
    <div class="cards">
      <div class="card green"><div class="label">Cobrado</div><div class="value">${fmt(totCob)}</div></div>
      <div class="card red"><div class="label">Gastado</div><div class="value">${fmt(totGas)}</div></div>
      <div class="card ${totCob - totGas < 0 ? "red" : "green"}"><div class="label">Neto</div><div class="value">${fmt(totCob - totGas)}</div></div>
      <div class="card amber"><div class="label">Por cobrar</div><div class="value">${fmt(totPen)}</div></div>
    </div>

    <div class="section-title">Flujo mensual — cobrado vs gastado</div>
    <div class="panel">
      <div class="chart-flex">
        ${months.map(m => `
          <div class="chart-col" title="${periodLabel(m)} · cobrado ${fmt(cobrado[m])} · esperado ${fmt(esperado[m])} · gastado ${fmt(gastado[m])} · por cobrar ${fmt(porCobrar[m])}">
            <div class="chart-bars">
              <div class="chart-stack">
                ${esperado[m] > 0 ? `<div class="chart-bar in exp" style="height:${Math.max(2, esperado[m] / maxV * 140)}px"></div>` : ""}
                <div class="chart-bar in" style="height:${Math.max(2, cobrado[m] / maxV * 140)}px"></div>
              </div>
              <div class="chart-bar out" style="height:${Math.max(2, gastado[m] / maxV * 140)}px"></div>
            </div>
            <div class="mlabel">${MONTHS[monthOf(m) - 1]}</div>
          </div>`).join("")}
        <div class="chart-col preview" title="${periodLabel(preview)} (estimado) · cobro est. ${fmt(estIn)} · gasto est. ${fmt(estOut)}">
          <div class="chart-bars">
            <div class="chart-bar in prev" style="height:${Math.max(2, estIn / maxV * 140)}px"></div>
            <div class="chart-bar out prev" style="height:${Math.max(2, estOut / maxV * 140)}px"></div>
          </div>
          <div class="mlabel">${MONTHS[monthOf(preview) - 1]}*</div>
        </div>
      </div>
      <div class="chart-legend">
        <span><i style="background:var(--green)"></i> Cobrado</span>
        <span><i style="background:repeating-linear-gradient(-45deg,var(--green) 0 2px,transparent 2px 5px);opacity:.7"></i> Esperado cobro</span>
        <span><i style="background:var(--red)"></i> Gastado</span>
        <span><i style="background:var(--green);opacity:.4"></i><i style="background:var(--red);opacity:.4"></i> * estimado</span>
        <span class="muted">(pasa el cursor para ver importes)</span>
      </div>
    </div>

    <div class="section-title">Gastos por categoría</div>
    <div class="panel">
      ${catTotal > 0 && catEntries.length ? `
        <div class="donut-wrap">
          <div class="donut" style="background:conic-gradient(${catSegs.map(s => `${s.color} ${s.from}% ${s.to}%`).join(",")})">
            <div class="donut-center">${fmt(catTotal)}</div>
          </div>
          <div class="legend">
            ${catSegs.map(s => `<div><span class="dot" style="background:${s.color}"></span>${esc(s.c)} · <strong>${fmt(s.v)}</strong> <span class="muted">(${Math.round(s.v / catTotal * 100)}%)</span></div>`).join("")}
          </div>
        </div>` : `<div class="empty-state">Sin gastos registrados en el periodo.</div>`}
    </div>

    <div class="section-title">Cobrado por cliente</div>
    <div class="panel">
      ${cliEntries.length ? `<div class="hbars">
        ${cliEntries.map(([cid, v]) => {
          const c = clientById(cid);
          return `<div class="hbar-row">
            <span class="name">${c ? esc(c.name) : "—"}</span>
            <span class="track"><span class="fill" style="display:block;width:${v / cliMax * 100}%"></span></span>
            <span class="val">${fmt(v)}</span>
          </div>`;
        }).join("")}
      </div>` : `<div class="empty-state">Sin cobros en el periodo.</div>`}
    </div>
  `;

  view.querySelectorAll("[data-grange]").forEach(b => b.onclick = () => { ui.gRange = +b.dataset.grange; render(); });
}

/* ---------- Modal de gasto ---------- */

const eBackdrop = document.getElementById("expense-modal-backdrop");
const eForm = document.getElementById("expense-form");

function openExpenseModal(e) {
  document.getElementById("em-title").textContent = "Editar gasto";
  document.getElementById("em-id").value = e.id;
  document.getElementById("em-concept").value = e.concept || "";
  document.getElementById("em-category").innerHTML = EXP_CATS
    .map(c => `<option${c === e.category ? " selected" : ""}>${c}</option>`).join("");
  document.getElementById("em-amount").value = e.amount ?? "";
  document.getElementById("em-period").value = e.period || currentPeriod();
  document.getElementById("em-account").innerHTML = state.accounts
    .map(a => `<option value="${a.id}"${a.id === e.accountId ? " selected" : ""}>${esc(a.name)}</option>`).join("");
  document.getElementById("em-status").value = e.status || "pendiente";
  document.getElementById("em-paiddate").value = e.paidDate || "";
  document.getElementById("em-fundclient").innerHTML = `<option value="">— pago con cuenta —</option>` +
    state.clients.map(c => `<option value="${c.id}"${e.coverClientId === c.id ? " selected" : ""}>${esc(c.name)}</option>`).join("");
  document.getElementById("em-fundamount").value = e.coverAmount || "";
  document.getElementById("em-kind").textContent = e.kind === "eventual" ? "eventual" : "fijo";
  document.getElementById("btn-delete-expense").hidden = false;
  toggleExpensePaidRow();
  eBackdrop.hidden = false;
}

function closeExpenseModal() { eBackdrop.hidden = true; }

function toggleExpensePaidRow() {
  document.getElementById("em-row-paid").hidden = document.getElementById("em-status").value !== "pagado";
}

eForm.onsubmit = ev => {
  ev.preventDefault();
  const id = document.getElementById("em-id").value;
  const old = state.expenses.find(x => x.id === id);
  if (old) removeExpenseContribution(old);
  const isPaid = document.getElementById("em-status").value === "pagado";
  const period = document.getElementById("em-period").value;
  const data = {
    concept: document.getElementById("em-concept").value.trim() || "Gasto",
    category: document.getElementById("em-category").value,
    amount: parseFloat(document.getElementById("em-amount").value) || 0,
    period,
    status: isPaid ? "pagado" : "pendiente",
    paidDate: isPaid ? (document.getElementById("em-paiddate").value || new Date().toISOString().slice(0, 10)) : "",
    accountId: document.getElementById("em-account").value,
    coverClientId: document.getElementById("em-fundclient").value || null,
    coverAmount: parseFloat(document.getElementById("em-fundamount").value) || 0,
  };
  if (old) Object.assign(old, data);
  else state.expenses.push({
    id: uid(), templateId: null, kind: "eventual",
    notes: "", createdAt: Date.now(), ...data,
  });
  const rec = old || state.expenses[state.expenses.length - 1];
  addExpenseContribution(rec);
  save(); closeExpenseModal(); render();
};

document.getElementById("btn-delete-expense").onclick = () => {
  const id = document.getElementById("em-id").value;
  const e = state.expenses.find(x => x.id === id);
  if (!e || !confirm(`¿Eliminar el gasto "${e.concept}"?`)) return;
  removeExpenseContribution(e);
  state.expenses = state.expenses.filter(x => x.id !== id);
  save(); closeExpenseModal(); render();
};

document.getElementById("em-cancel").onclick = closeExpenseModal;
document.getElementById("em-close").onclick = closeExpenseModal;
eBackdrop.onclick = ev => { if (ev.target === eBackdrop) closeExpenseModal(); };
document.getElementById("em-status").onchange = toggleExpensePaidRow;

/* ---------- Modal de pago ---------- */

const backdrop = document.getElementById("modal-backdrop");
const form = document.getElementById("payment-form");

function openPaymentModal(charge, defaults = {}) {
  const cSel = document.getElementById("f-client");
  cSel.innerHTML = state.clients.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join("");

  document.getElementById("modal-title").textContent = charge ? "Editar cobro" : "Nuevo cobro";
  document.getElementById("btn-delete-payment").hidden = !charge;
  const kindNow = charge?.kind || defaults.kind || "mensualidad";
  const svcIdNow = charge?.serviceId || defaults.serviceId || "";
  document.getElementById("btn-delete-service").hidden = !(kindNow === "mensualidad" && svcIdNow);

  document.getElementById("f-id").value = charge?.id || "";
  cSel.value = charge?.clientId || defaults.clientId || state.clients[0]?.id;
  document.getElementById("f-type").value = charge?.kind || defaults.kind || "mensualidad";
  document.getElementById("f-period").value = charge?.period || defaults.period || currentPeriod();
  document.getElementById("f-amount").value = charge?.amount ?? defaults.amount ?? "";
  document.getElementById("f-status").value = charge?.status || "pendiente";
  document.getElementById("f-paiddate").value = charge?.paidDate || "";
  document.getElementById("f-paidin").value = charge?.paidIn || charge?.period || defaults.period || currentPeriod();
  document.getElementById("f-concept").value = charge?.concept || "";
  document.getElementById("f-sync-service").checked = false;
  document.getElementById("f-account").innerHTML = `<option value="">— ninguna —</option>` +
    state.accounts.map(a => `<option value="${a.id}">${esc(a.name)}</option>`).join("");
  document.getElementById("f-account").value = charge?.accountId || "";
  populateServices(charge?.serviceId || defaults.serviceId || "");
  toggleServiceRow();

  backdrop.hidden = false;
}

function populateServices(selectedId = "") {
  const cid = document.getElementById("f-client").value;
  const sel = document.getElementById("f-service");
  sel.innerHTML = `<option value="">— crear servicio nuevo (usa el concepto) —</option>` +
    state.services.filter(s => s.clientId === cid)
      .map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join("");
  sel.value = selectedId;
}

function toggleServiceRow() {
  const isMens = document.getElementById("f-type").value === "mensualidad";
  document.getElementById("row-service").hidden = !isMens;
  document.getElementById("row-sync-service").hidden = !isMens;
  // Fechas de pago solo importan si el cobro ya está pagado
  document.getElementById("row-paid").hidden = document.getElementById("f-status").value !== "pagado";
}

function closeModal() { backdrop.hidden = true; }

form.onsubmit = e => {
  e.preventDefault();
  const id = document.getElementById("f-id").value;
  const kind = document.getElementById("f-type").value;
  let serviceId = kind === "mensualidad" ? (document.getElementById("f-service").value || null) : null;
  let sv = serviceId ? serviceById(serviceId) : null;
  const period = document.getElementById("f-period").value;
  const clientId = document.getElementById("f-client").value;
  const amount = parseFloat(document.getElementById("f-amount").value) || 0;
  const rawConcept = document.getElementById("f-concept").value.trim();
  // Mensualidad sin servicio elegido: crear la igualita sola con el concepto como nombre
  if (kind === "mensualidad" && !sv) {
    sv = state.services.find(s => s.clientId === clientId && s.name.toLowerCase() === (rawConcept || "Iguala").toLowerCase());
    if (!sv) {
      sv = { id: uid(), clientId, name: rawConcept || "Iguala", amount, payDay: null, startPeriod: period, active: true };
      state.services.push(sv);
    }
    serviceId = sv.id;
  }
  const paidIn = document.getElementById("f-paidin").value || period;
  const isPaid = document.getElementById("f-status").value === "pagado";
  const data = {
    clientId,
    serviceId, kind, period,
    amount,
    status: document.getElementById("f-status").value,
    paidDate: isPaid ? document.getElementById("f-paiddate").value : "",
    paidIn: isPaid && paidIn !== period ? paidIn : null,
    accountId: document.getElementById("f-account").value || null,
    concept: rawConcept || (sv ? `${sv.name} ${periodLabel(period)}` : ""),
  };
  if (data.status === "pagado" && !data.paidDate) data.paidDate = new Date().toISOString().slice(0, 10);
  if (id) {
    const p = state.charges.find(x => x.id === id);
    if (p) {
      removeChargeContribution(p);
      Object.assign(p, data);
      addChargeContribution(p);
    }
  } else {
    const nw = { id: uid(), createdAt: Date.now(), notes: "", ...data };
    state.charges.push(nw);
    addChargeContribution(nw);
  }
  // Opción: propagar el monto al servicio para los meses futuros
  if (sv && document.getElementById("f-sync-service").checked) sv.amount = data.amount;
  save(); closeModal(); render();
};

document.getElementById("btn-delete-payment").onclick = () => {
  const id = document.getElementById("f-id").value;
  if (!id || !confirm("¿Eliminar este cobro?")) return;
  const p = state.charges.find(x => x.id === id);
  if (p) removeChargeContribution(p);
  state.charges = state.charges.filter(p => p.id !== id);
  save(); closeModal(); render();
};

// Eliminar el SERVICIO entero (no solo un mes): quita la iguala y sus cobros
document.getElementById("btn-delete-service").onclick = () => {
  const sid = document.getElementById("f-service").value || state.charges.find(p => p.id === document.getElementById("f-id").value)?.serviceId;
  const sv = serviceById(sid);
  if (!sv) return;
  const n = state.charges.filter(p => p.serviceId === sv.id).length;
  if (!confirm(`¿Eliminar el servicio "${sv.name}" y sus ${n} cobro(s)?`)) return;
  state.charges.filter(p => p.serviceId === sv.id).forEach(removeChargeContribution);
  state.services = state.services.filter(s => s.id !== sv.id);
  state.charges = state.charges.filter(p => p.serviceId !== sv.id);
  save(); closeModal(); render();
};

document.getElementById("btn-cancel").onclick = closeModal;
document.getElementById("modal-close").onclick = closeModal;
backdrop.onclick = e => { if (e.target === backdrop) closeModal(); };
document.addEventListener("keydown", e => { if (e.key === "Escape") { closeModal(); closeClientModal(); closeExpenseModal(); } });

/* ---------- Modal: alta rápida de cliente ---------- */

const cBackdrop = document.getElementById("client-modal-backdrop");
const cForm = document.getElementById("client-form-modal");

function openClientModal() {
  cForm.reset();
  document.getElementById("cm-start").value = currentPeriod();
  cBackdrop.hidden = false;
}

function closeClientModal() { cBackdrop.hidden = true; }

cForm.onsubmit = e => {
  e.preventDefault();
  const name = document.getElementById("cm-name").value.trim();
  if (!name) return;
  const cid = uid();
  state.clients.push({
    id: cid, name,
    color: PALETTE[state.clients.length % PALETTE.length],
    notes: "", active: true,
  });
  const svcName = document.getElementById("cm-svc").value.trim();
  if (svcName) {
    state.services.push({
      id: uid(), clientId: cid, name: svcName,
      amount: parseFloat(document.getElementById("cm-amount").value) || 0,
      payDay: parseInt(document.getElementById("cm-day").value, 10) || null,
      startPeriod: document.getElementById("cm-start").value || currentPeriod(),
      active: true,
    });
  }
  save(); closeClientModal(); render();
};

document.getElementById("cm-cancel").onclick = closeClientModal;
document.getElementById("cm-close").onclick = closeClientModal;
cBackdrop.onclick = e => { if (e.target === cBackdrop) closeClientModal(); };

// Al cambiar cliente/tipo/servicio: repoblar servicios y prellenar monto
document.getElementById("f-type").onchange = () => { toggleServiceRow(); prefillAmount(); };
document.getElementById("f-status").onchange = toggleServiceRow;
document.getElementById("f-client").onchange = () => { populateServices(); prefillAmount(); };
document.getElementById("f-service").onchange = prefillAmount;
function prefillAmount() {
  const amountEl = document.getElementById("f-amount");
  if (amountEl.value) return;
  if (document.getElementById("f-type").value !== "mensualidad") return;
  const sv = serviceById(document.getElementById("f-service").value);
  if (sv?.amount) amountEl.value = sv.amount;
}

/* ---------- Delegación: clic para editar pagos ---------- */

view.addEventListener("click", e => {
  const payBtn = e.target.closest("[data-pay]");
  if (payBtn) {
    const key = payBtn.dataset.pay;
    const today = new Date().toISOString().slice(0, 10);
    if (key.startsWith("V:")) {
      // Mensualidad esperada sin registro: se crea ya pagada
      const [clientId, serviceId, period] = key.slice(2).split("|");
      const sv = serviceById(serviceId);
      if (!sv) return;
      state.charges.push({
        id: uid(), clientId, serviceId, kind: "mensualidad", period,
        concept: `${sv.name} ${periodLabel(period)}`, amount: expectedAmount(sv, period),
        status: "pagado", paidDate: today, notes: "", createdAt: Date.now(),
      });
      addChargeContribution(state.charges[state.charges.length - 1]);
    } else {
      const p = state.charges.find(x => x.id === key);
      if (!p) return;
      p.status = "pagado";
      if (!p.paidDate) p.paidDate = today;
      addChargeContribution(p);
    }
    save(); render();
    return;
  }
  const nRow = e.target.closest("[data-new]");
  if (nRow) {
    const [clientId, serviceId, period] = nRow.dataset.new.split("|");
    openPaymentModal(null, { clientId, serviceId, period, kind: "mensualidad" });
    return;
  }
  const row = e.target.closest("[data-edit]");
  if (!row) return;
  const p = state.charges.find(x => x.id === row.dataset.edit);
  if (p) openPaymentModal(p);
});

/* ---------- Tabs ---------- */

document.querySelectorAll(".tab").forEach(t => {
  t.onclick = () => { ui.tab = t.dataset.tab; render(); };
});

/* ---------- Exportar / Importar ---------- */

document.getElementById("btn-export").onclick = () => {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `wtfim-respaldo-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
};

document.getElementById("import-file").onchange = e => {
  const f = e.target.files[0];
  if (!f) return;
  const r = new FileReader();
  r.onload = () => {
    try {
      let s = JSON.parse(r.result);
      if (!Array.isArray(s.clients) || (!Array.isArray(s.charges) && !Array.isArray(s.payments)))
        throw new Error("formato inválido");
      if (!confirm("Esto reemplazará todos los datos actuales. ¿Continuar?")) return;
      if (!Array.isArray(s.charges)) s = migrateV1(s);
      if (!Array.isArray(s.services)) s.services = [];
      ensureFinance(s);
      state = s;
      save(); render();
    } catch (err) {
      alert("Archivo inválido: " + err.message);
    }
    e.target.value = "";
  };
  r.readAsText(f);
};

/* ---------- Sync con Supabase ---------- */

const CFG = window.WTFIM_CFG || {};
const syncEnabled = () => Boolean(CFG.url && CFG.key && !CFG.url.includes("TU-PROYECTO"));

function setSync(status) {
  const el = document.getElementById("sync-status");
  if (!el) return;
  if (!syncEnabled()) {
    el.textContent = "· local";
    el.style.color = "var(--muted)";
    el.title = "Sin Supabase: los datos solo viven en este navegador";
    return;
  }
  const map = { busy: ["nube…", "var(--amber)"], ok: ["nube ✓", "var(--green)"], err: ["nube ✕", "var(--red)"] };
  const [txt, color] = map[status] || map.ok;
  el.textContent = txt;
  el.style.color = color;
  el.title = "Sincronizado con Supabase";
}

const sbHeaders = () => ({
  apikey: CFG.key,
  Authorization: `Bearer ${CFG.key}`,
  "Content-Type": "application/json",
});

async function remoteLoad() {
  const res = await fetch(`${CFG.url}/rest/v1/wtfim_state?id=eq.2&select=data`, { headers: sbHeaders(), cache: "no-store" });
  if (!res.ok) throw new Error("remoteLoad " + res.status);
  const rows = await res.json();
  return rows[0]?.data || null;
}

async function remoteSave(data) {
  const res = await fetch(`${CFG.url}/rest/v1/wtfim_state`, {
    method: "POST",
    headers: { ...sbHeaders(), Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify([{ id: 2, data }]),
  });
  if (!res.ok) throw new Error("remoteSave " + res.status);
}

let saveTimer = null;
let booting = true; // ningún push hasta que bootSync decida qué versión manda
function queueRemoteSave() {
  if (!syncEnabled() || booting) return;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    setSync("busy");
    try { await remoteSave(state); setSync("ok"); }
    catch (e) { console.error("sync:", e); setSync("err"); }
  }, 400);
}

// Al arrancar: jala la nube si es mas reciente; si la nube esta vacia, sube lo local
async function bootSync() {
  setSync("busy");
  if (!syncEnabled()) { booting = false; setSync(); return; }
  try {
    let remote = await remoteLoad();
    if (remote && Array.isArray(remote.payments)) remote = migrateV1(remote);
    if (remote) ensureFinance(remote);
    if (!remote) {
      await remoteSave(state);
    } else if ((remote.savedAt || 0) >= bootSavedAt) {
      // Remoto gana en empate: semillas y estados viejos (sin savedAt) ceden
      state = remote;
      localStorage.setItem(LS_KEY, JSON.stringify(state));
      render();
    } else {
      // Local más reciente que la nube: subir para que ambos dispositivos converjan
      await remoteSave(state);
    }
    setSync("ok");
  } catch (e) {
    console.error("sync:", e);
    setSync("err");
  }
  booting = false;
}

/* ---------- Init ---------- */

render();
bootSync();
