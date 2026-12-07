import type { RolePermissions } from './roles';

/**
 * Every place in ICAPROC you can navigate to — the single list behind BOTH the
 * menu and Spotlight's "Pages" results.
 *
 * Keeping one list is the point: a module that exists in the nav but not in
 * search (or the reverse) is how an ERP grows corners nobody can find. Deep
 * destinations that are NOT menu entries (a Settings tab, a Catalog tab, the
 * receive flow) carry `inNav: false` — they are reachable by search and by the
 * screen that owns them, without bloating the menu.
 *
 * Gating mirrors the nav exactly: `section` is the flow the role must have,
 * `cap` an extra capability. Anything a role can't open is not indexed for it,
 * so search never advertises a locked door.
 */

/**
 * `trading` = either trading flow (buySide OR sellSide) — used by the Item
 * hub, which is the pivot BETWEEN the two flows and must be reachable from
 * both sides. It is not a capability of its own: it derives from the two
 * flow booleans, so the role matrix stays the single authority.
 */
export type NavSection = 'buySide' | 'sellSide' | 'projects' | 'trading' | null;

/**
 * Where a role lands when it signs in with no particular page in mind.
 *
 * This is not cosmetic: sign-in used to send EVERYONE to /purchasing, and a
 * sell-side account has no buy-side access, so the first thing a new sales
 * admin ever saw was "Access restricted" — an account that worked perfectly,
 * reading as a broken one. Send each role somewhere it can actually open.
 * The dashboard is the safe floor: every signed-in role may open it.
 */
export const homeFor = (perms: RolePermissions | null): string => {
  if (!perms) return '/';
  if (perms.buySide) return '/purchasing';
  if (perms.sellSide && perms.canEditSalesDocs) return '/sales';
  // Single-job roles land ON that job — the dashboard has little to tell a
  // picker or a service desk, and an empty home screen reads as a broken one.
  if (perms.canManageStock) return '/stock';
  if (perms.canHandleService) return '/aftersales';
  return '/';
};

/** Does this role pass a section gate? (null = open to everyone signed in) */
export const sectionAllowed = (perms: RolePermissions | null, s: NavSection): boolean =>
  !s || !perms || (s === 'trading' ? (perms.buySide || perms.sellSide) : perms[s]);

export interface Destination {
  href: string;
  label: string;                    // what the menu/search shows
  group: string;                    // section header ("Buy side", "Admin"…)
  section: NavSection;              // flow gate
  cap?: keyof RolePermissions;      // extra capability gate (all must pass)
  /** A page gated on "A OR B" — any one of these is enough. */
  caps?: (keyof RolePermissions)[];
  /** What this screen is for — Spotlight's sub-line. */
  hint?: string;
  /** Synonyms people actually type. Searched, never displayed. */
  keywords?: string;
  /** In the menu, or search-only (deep links, tabs). */
  inNav?: boolean;
  /**
   * In the menu ONLY for a role that cannot open this page: the screen is a
   * tab there (owner, 2026-10-23: Invoices, Delivery, Serial Numbers and After
   * Sales are tabs on Sales Orders). Whoever has Sales Orders reaches it in one
   * click from there; whoever's job it is alone — the warehouse, the service
   * desk, finance — keeps it in their menu.
   */
  navUnlessOpen?: string;
}

export const DESTINATIONS: Destination[] = [
  { href: '/', label: 'Dashboard', group: 'Home', section: null, inNav: true,
    hint: 'Today at a glance — outstanding, paid this month, stock value',
    keywords: 'home start overview kpi' },
  // Search-only: the header clock links here, so the menu stays lean.
  { href: '/changelog', label: "What's New", group: 'Home', section: null, inNav: false,
    hint: 'The update log — what changed, and when',
    keywords: 'changelog updates news release log history version' },

  // ── Purchasing (owner's naming, 2026-08-07) ──────────────────────────────
  // The group is PURCHASING, not "Buy", and its workspaces are listed one by
  // one rather than hidden behind a single entry: the tabs are where the work
  // actually happens, so the menu names them. (The item screens — Editor,
  // Market Intel — live in the Catalog block below, with the rest of the
  // item lenses.)
  // FOUR entries (owner, 2026-10-23: "go ahead, same 4 entries for buy admin too"):
  // Deal Lookup · Item Editor · Suppliers · Stock. A month of 42.0_page_views: Deal
  // Lookup 90 opens and Item Editor 78; New Deal, Progress and Payments were reached
  // from the Purchasing tab bar, never the menu (1, 0, 0 menu clicks), so they are
  // search-only and stay one click away in that bar — New Deal is also a button on
  // Deal Lookup. Lead Times is a view of Suppliers; Receive Goods and Landed Cost are
  // buttons on Stock (and Deal Lookup links receiving where a PO needs it).
  // Deal Lookup leads: it is the purchasing hub.
  { href: '/purchasing?tab=lookup', label: 'Deal Lookup', group: 'Purchasing', section: 'buySide', inNav: true,
    hint: 'Every PI → PO → payment as one deal',
    keywords: 'deals pi po payments history search catalog' },
  // The Inbox (2026-11-22, zero-entry ERP): drop a supplier's PI / quote and
  // the system reads it and proposes the deal. Search-only, like New Deal —
  // the menu stays the owner's four entries; it is a button on Deal Lookup,
  // beside New deal, where the deals are.
  { href: '/inbox', label: 'Inbox', group: 'Purchasing', section: 'buySide', inNav: false,
    hint: 'Drop a supplier PI or quote; ICAPROC reads it and proposes the deal',
    keywords: 'inbox upload document pdf photo scan read ai pi proforma quote zero entry kotak masuk unggah foto' },
  // Item Editor led Purchasing from 2026-08-10 (owner's call): the component
  // master sits beside New Deal, the two buy-side entry points, which is where
  // the buyer expects it — more intuitive than filed under Catalog.
  { href: '/purchasing?tab=catalog', label: 'Item Editor', group: 'Purchasing', section: 'buySide', inNav: true,
    hint: 'The component master — models, prices, specs, links',
    keywords: 'catalog components parts items master editor sku spec' },
  // Supplier Quotes + Purchase Orders merged into ONE entry form (2026-08-04):
  // record a PI, or PI + PO in one save, or raise the PO for a stored quote.
  // Old names stay as keywords so Spotlight muscle memory keeps working.
  { href: '/purchasing?tab=quoting', label: 'New Deal', group: 'Purchasing', section: 'buySide', inNav: false,
    hint: 'Record a supplier quote / PI — alone or straight to its PO',
    keywords: 'pi proforma quote entry new catalog supplier quotes po purchase order raise deal' },
  // The board the team opens first thing: which PO is at which stage. It sits
  // before Payments because that is the order the morning runs — look at the
  // board, see what needs paying, go and pay it.
  { href: '/purchasing?tab=progress', label: 'Progress', group: 'Purchasing', section: 'buySide', inNav: false,
    hint: 'Which PO is at which stage — PI, PO, payments, docs, PIB',
    keywords: 'kanban board progress stage milestone status pipeline basecamp impor import track' },
  // Where the goods are, courier-style: BL, vessel, ETA, customs, delivered.
  // Deal Lookup on "On the way" since the Shipments tab folded into it (2026-12-07).
  { href: '/purchasing?tab=lookup&ship=1', label: 'Shipments', group: 'Purchasing', section: 'buySide', inNav: false,
    hint: 'Where each import is — BL, vessel, ETA, customs, delivery',
    keywords: 'shipment tracking bl bill of lading awb vessel ship kapal eta etd container kontainer pengiriman customs pib sppb demurrage vesselfinder' },
  { href: '/purchasing?tab=financials', label: 'Payments', group: 'Purchasing', section: 'buySide', cap: 'canViewBankFees', inNav: false,
    hint: 'Record supplier payments, bank fees and landed costs',
    keywords: 'payment batch remittance costs fees ap payable financials money supplier' },
  { href: '/suppliers', label: 'Suppliers', group: 'Purchasing', section: 'buySide', inNav: true,
    hint: 'Vendor profiles, purchase volume, outstanding payables',
    keywords: 'vendors payables' },
  { href: '/suppliers/lead-times', label: 'Lead Times', group: 'Purchasing', section: 'buySide', inNav: false,
    hint: 'How long each supplier takes: quote → PO → payment → fully received',
    keywords: 'lead time delivery speed late on time supplier performance waktu tunggu terlambat' },
  // Buy-side roles keep Stock; the warehouse reaches it through the capability
  // that names its job, without being handed the buy prices next door.
  { href: '/stock', label: 'Stock', group: 'Purchasing', section: null, caps: ['buySide', 'canManageStock'], inNav: true,
    hint: 'On-hand per warehouse, moving-average cost, shortages',
    keywords: 'inventory warehouse gudang on hand balance' },
  // Promoted out of hiding: booking goods in is a daily warehouse job and the
  // moment landed cost enters the system — it should not be search-only.
  { href: '/stock/receive', label: 'Receive Goods', group: 'Purchasing', section: null, cap: 'canManageStock', inNav: false,
    hint: 'Book goods in against a purchase order (GRN)',
    keywords: 'grn goods receipt receiving inbound terima barang' },
  // The other half of receiving: the bills that arrive after the goods do.
  { href: '/stock/reconcile', label: 'Landed Cost', group: 'Purchasing', section: 'buySide', inNav: false,
    hint: 'True up stock cost when the freight, duty and final payment land',
    keywords: 'landed cost true up reconcile variance freight duty revaluation biaya' },
  // The bare /purchasing URL still resolves (it opens the Item Editor tab) —
  // search-only so the menu is not saying the same thing twice.
  { href: '/purchasing', label: 'Purchasing', group: 'Purchasing', section: 'buySide', inNav: false,
    hint: 'The procure-to-pay workspace',
    keywords: 'procurement buying purchase' },

  // ── Sales (owner's wording 2026-08-07; the section gate stays `sellSide`) ──
  // Sales Orders leads (owner, 2026-10-23: the most-opened sell-side screen);
  // Invoices, Delivery, Serial Numbers and After Sales are its tabs.
  { href: '/sales', label: 'Sales Orders', group: 'Sales', section: 'sellSide', cap: 'canEditSalesDocs', inNav: true,
    hint: 'Quotations → orders → invoices → delivery (DQ → PQ → SO)',
    keywords: 'sales quotation dq pq sq so price quote order penawaran' },
  { href: '/sales/new', label: 'New Quotation', group: 'Sales', section: 'sellSide', cap: 'canEditSalesDocs', inNav: false,
    hint: 'Start a new sales quotation',
    keywords: 'new quote create sq penawaran baru sales' },
  // Owner-only, and always has been — the nav used to advertise it to every
  // sell-side role, so search offered a door that bounced them.
  { href: '/sales/library', label: 'Sales · Description Library', group: 'Sales', section: 'sellSide', cap: 'canManageUsers', inNav: false,
    hint: 'Curated line texts that feed the item picker',
    keywords: 'library descriptions text' },
  // Products lives with Sales — it is the list the sales team quotes from, in
  // their own words (internal description, tier price, live stock; never a
  // brand or supplier model). The item's OTHER lenses sit in Catalog.
  { href: '/products', label: 'Products', group: 'Sales', section: null, cap: 'canViewSellingPrice', inNav: true,
    hint: 'What we sell, with tier prices and live stock',
    keywords: 'catalogue catalog items selling price tier products' },
  // Gated on the capability alone: the service desk keeps customer records
  // current as part of a service call, without being a sell-side role.
  { href: '/customers', label: 'Customers', group: 'Sales', section: null, cap: 'canManageCustomers', inNav: true,
    hint: 'CRM — customers, contacts, account managers',
    keywords: 'crm clients contacts buyers' },
  { href: '/invoices', label: 'Invoices', group: 'Sales', section: null, caps: ['canEditSalesDocs', 'canRecordReceipts'], inNav: true, navUnlessOpen: '/sales',
    hint: 'Accounts receivable — issued, received, outstanding',
    keywords: 'ar receivable billing tagihan' },
  { href: '/delivery', label: 'Delivery', group: 'Sales', section: null, caps: ['canEditSalesDocs', 'canManageStock'], inNav: true, navUnlessOpen: '/sales',
    hint: 'Delivery orders and Surat Jalan',
    keywords: 'do surat jalan shipping dispatch' },
  // The unit register: the warehouse writes it while packing, after-sales reads
  // it from a label. Both sides of that need the door.
  { href: '/serials', label: 'Serial Numbers', group: 'Sales', section: null, caps: ['canManageStock', 'canEditSalesDocs', 'canHandleService'], inNav: true, navUnlessOpen: '/sales',
    hint: 'Record the serial numbers on a delivery, and find the order from one',
    keywords: 'serial number sn unit register nomor seri warranty label' },
  { href: '/aftersales', label: 'After Sales', group: 'Sales', section: null, cap: 'canHandleService', inNav: true, navUnlessOpen: '/sales',
    hint: 'Service & warranty cases — repairs, replacements, complaints',
    keywords: 'service warranty klaim garansi rma repair replacement complaint case claim' },
  { href: '/support-letters', label: 'Support Letters', group: 'Sales', section: 'sellSide', inNav: true,
    hint: 'Surat Dukungan — our backing for a reseller entering a tender',
    keywords: 'surat dukungan support letter principal distributor tender lelang project dukungan sd reseller' },

  // ── Finance ───────────────────────────────────────────────────────────────
  // Cash work used to be scattered: AR under Sell, AP buried in a Purchasing
  // tab, banks in a group of one. Payables moves here — the money side of a
  // PO is a treasury job, not a procurement one. (Renamed Money → Finance
  // 2026-07-30, owner's wording.)
  // The group holds one entry, so it names itself "Finance" rather than
  // "Finance Banks" (owner, 2026-08-07). "banks" stays a keyword so Spotlight
  // muscle memory still lands here.
  { href: '/banks', label: 'Finance', group: 'Finance', section: null, cap: 'canViewBanks', inNav: true,
    hint: 'Bank accounts, statements and cash position',
    keywords: 'bank banks account cash balance statement rekening money finance treasury' },

  // ── Analytics — OWNER ONLY (canViewAnalytics, decided 2026-07-30) ─────────
  // Two analytics screens plus the Item hub. The names say which question
  // each answers: what did we SPEND, what does an ITEM look like end-to-end,
  // and what did we EARN.
  // Pricing Intelligence, Cash Cycle and Exchange Rates moved to the Item
  // hub's per-item tabs (2026-08-11) — their keywords moved with them.
  // On the Dashboard since 2026-10-23 (owner: "insights spend and cash should
  // be part of dashboard") — its three views are dashboard panels, and this
  // screen stays one search away as their full-screen version.
  { href: '/spend-cash', label: 'Spend & Cash', group: 'Insights', section: null, cap: 'canViewAnalytics', inNav: false,
    hint: 'Spend analytics, cost breakdown, positioning map — also on the Dashboard',
    keywords: 'insights analytics reports spend tuc costs positioning' },
  // The menu looking at itself. Owner-only, and search-only in the menu — a
  // module whose whole subject is "there are too many menu entries" does not
  // get to add one (and if it turns out to be opened daily, its own numbers
  // will say so and it can be promoted on the evidence).
  { href: '/usage', label: 'Screen Usage', group: 'Insights', section: null, cap: 'canViewAnalytics', inNav: false,
    hint: 'Which screens get opened, by whom, and how many clicks deep',
    keywords: 'usage analytics telemetry page views traffic menu audit adoption dead pages clicks navigation which pages used' },
  // Search-only since 2026-10-22 (owner: "item hub, selling prices, profitability usually has
  // almost the same overlapping stuffs"): opened once in a month (42.0_page_views). The
  // per-item answers live on Selling Prices › Prices; this stays the month's results and
  // the cash cycle, reached from search and from the dashboard's Top products / customers.
  { href: '/profitability', label: 'Profitability', group: 'Insights', section: null, cap: 'canViewEconomics', inNav: false,
    hint: 'GP per item / customer / rep, capital allocation, cash cycle',
    keywords: 'economics margin profit gp ccc dio dso dpo turnover position capital allocation gmroi' },
  // The P&L is a TAB on Profitability, not a page: same facts, third question.
  // Search-only, because the menu already names the room it lives in — but
  // "profit and loss" and "laba rugi" are what someone actually types.
  { href: '/profitability?tab=statement', label: 'P&L Statement', group: 'Insights', section: null, cap: 'canViewEconomics', inNav: false,
    hint: 'Monthly, quarterly and yearly gross profit by category and item',
    keywords: 'pl p&l profit and loss statement laba rugi income statement monthly quarterly yearly margin cogs tuc category item report' },
  // ── Catalog — the item and its back-office lenses (consolidated 2026-08-10) ─
  // The Item Hub (the 360° page — the pivot of the whole system) leads, then
  // the record itself, the market, and our price ladder. The sell team's
  // Products list lives in Sales, where they reach for it; Catalog is the
  // back-office view of the same item. Every entry keeps its own gate.
  // The list is search-only since 2026-10-22: Selling Prices › Prices is the item list people
  // work from, and every item's own hub page is one click from its detail there.
  { href: '/items', label: 'Item Hub', group: 'Catalog', section: 'trading', cap: 'canViewAnalytics', inNav: false,
    hint: 'Everything about one item — purchases, sales, pricing, FX, cash cycle, stock, specs',
    keywords: 'item hub component sku part product barang produk master 360 items pricing intelligence cash cycle exchange rate fx forex' },
  { href: '/specs', label: 'Tech Specs', group: 'Catalog', section: 'trading', cap: 'canEdit', inNav: true,
    hint: 'Enter a datasheet, and compare products side by side',
    keywords: 'specs specifications technical datasheet compare comparison side by side parameters json form' },
  { href: '/items/specs', label: 'Spec Readiness', group: 'Catalog', section: 'trading', cap: 'canViewAnalytics', inNav: false,
    hint: 'What the system calculators can size from — fill the missing specs',
    keywords: 'specs specifications calculator ready designer sizing missing data quality bom' },
  // Search-only since 2026-10-22: two competitor prices recorded in six months. It is linked
  // from each item's detail on Selling Prices › Prices, where the price is being decided.
  { href: '/purchasing?tab=market-intel', label: 'Market Intel', group: 'Catalog', section: 'buySide', inNav: false,
    hint: 'Competitor prices and what the market is charging',
    keywords: 'competitor market price intel benchmark rival' },
  // "Selling Prices" (owner, 2026-08-29). It was "Pricing Tiers" while the page
  // was only the tier ladder; it now OPENS on Set Pricing, because entering
  // prices moved off the Item Editor. "Selling" earns its place — it is the one
  // word that separates this from landed cost, which is the other price on
  // every one of these rows. Bare "Pricing" was rejected on 2026-08-11 for
  // being the ladder only; that reason has gone, but the ambiguity has not.
  { href: '/pricing', label: 'Selling Prices', group: 'Catalog', section: null, cap: 'canManagePricing', inNav: true,
    hint: 'Last cost and trend, margin per tier, lead time — and set the price',
    keywords: 'tiers markup discount floor margin pricing tier set pricing sell price harga jual selling price bulk' },
  // The buy-side AI assistant — answers questions over suppliers, costs, POs
  // and quotes. Search-only: it has no menu tile today, so Spotlight is how it
  // is reached. Gate matches the page (buySide, redirects otherwise).
  { href: '/ask', label: 'Ask ICAPROC', group: 'Insights', section: 'buySide', inNav: false,
    hint: 'Ask the AI about suppliers, costs, POs and quotes',
    keywords: 'ask ai assistant question chat query natural language help answer bot' },

  // ── Projects ──────────────────────────────────────────────────────────────
  { href: '/proposals', label: 'Proposals', group: 'Projects', section: 'projects', inNav: true,
    hint: 'EPC project proposals — C&I',
    keywords: 'epc project quote solar pv' },
  // The residential quick quote (owner, 2026-11-22: "the engineering will
  // survey, check, input variables and a quote immediately comes out"). A
  // phone screen for the site visit; search-only plus a button on Proposals.
  { href: '/proposals/residential', label: 'Residential Proposal', group: 'Projects', section: 'projects', cap: 'canEditQuotes', inNav: false,
    hint: 'Survey a house, get the residential proposal: sized from the PLN bill, priced',
    keywords: 'quick quote residential house home rumah tinggal survey survei pln bill tagihan instant cepat penawaran cepat' },
  // The advanced EPC costing (beta, owner 2026-10-11): strings, cables and the
  // priced BOM from one set of inputs. Beside the proposals, never inside them.
  // Costs and margins are on every row, so it is canEditQuotes' door.
  { href: '/proposals/bom', label: 'BOM Calculator', group: 'Projects', section: 'projects', cap: 'canEditQuotes', inNav: true,
    hint: 'Strings, DC/AC cable and the priced Bill of Material, calculated and checked',
    keywords: 'bom bill of material calculator kalkulator epc kabel cable string tray hon chuan excel' },
  // Owner-only: the page itself says so to everybody else.
  { href: '/proposals/library', label: 'Proposals · Description Library', group: 'Projects', section: 'projects', cap: 'canManageUsers', inNav: false,
    hint: 'Curated proposal line texts and default costs',
    keywords: 'library descriptions' },
  // Any projects role may REVIEW the duplicates; merging and renaming are
  // owner-only inside the page, which is why the door itself is not.
  { href: '/proposals/directory', label: 'Proposals · Directory', group: 'Projects', section: 'projects', inNav: false,
    hint: 'Merge duplicate customers, sites, addresses and brands',
    keywords: 'merge duplicates cleanup directory' },

  // ── Admin / configuration ────────────────────────────────────────────────
  { href: '/settings', label: 'Settings', group: 'Admin', section: null, cap: 'canManageUsers', inNav: true,
    hint: 'Formatting, defaults, company, banks and users',
    keywords: 'preferences configuration admin setup' },
  { href: '/settings?tab=format', label: 'Settings · Formatting', group: 'Admin', section: null, cap: 'canManageUsers', inNav: false,
    hint: 'Number, currency and date formats; list layout',
    keywords: 'number currency date format layout compact card separator' },
  { href: '/settings?tab=appearance', label: 'Settings · Appearance', group: 'Admin', section: null, cap: 'canManageUsers', inNav: false,
    hint: 'The default skin — dark, dim, light or paper',
    keywords: 'theme skin colour color dark light dim paper mode default appearance' },
  { href: '/settings?tab=menu', label: 'Settings · Menu', group: 'Admin', section: null, cap: 'canManageUsers', inNav: false,
    hint: 'Reorder the navigation — groups and the entries inside them',
    keywords: 'menu order reorder nav navigation arrange rearrange groups entries sidebar' },
  { href: '/settings?tab=dashboard', label: 'Settings · Dashboard', group: 'Admin', section: null, cap: 'canManageUsers', inNav: false,
    hint: 'The house dashboard — which widgets everyone starts with, and in what order',
    keywords: 'dashboard widgets panels home layout arrange reorder show hide tiles kpi customise customize' },
  { href: '/settings?tab=lists', label: 'Settings · Lists', group: 'Admin', section: null, cap: 'canManageUsers', inNav: false,
    hint: 'How each list opens — its default order and the period it covers',
    keywords: 'lists list default sort order period opening layout compact card' },
  { href: '/settings?tab=pricing', label: 'Settings · Pricing', group: 'Admin', section: null, cap: 'canManageUsers', inNav: false,
    hint: 'Rounding step, default markup, margin floor, customer tier',
    keywords: 'rounding markup tier floor default' },
  { href: '/settings?tab=fx', label: 'Settings · Exchange rates', group: 'Admin', section: null, cap: 'canManageUsers', inNav: false,
    hint: 'The company rate for USD and CNY, its log, and payments against it',
    keywords: 'exchange rate kurs fx benchmark usd cny rmb dollar yuan currency' },
  { href: '/settings?tab=defaults', label: 'Settings · Defaults', group: 'Admin', section: null, cap: 'canManageUsers', inNav: false,
    hint: 'PPN, payment terms, warehouse, thresholds',
    keywords: 'ppn vat tax terms warehouse slow mover drift' },
  { href: '/settings?tab=terms', label: 'Settings · Terms', group: 'Admin', section: null, cap: 'canManageUsers', inNav: false,
    hint: 'Sales payment and delivery term options',
    keywords: 'terms payment delivery conditions sales options library' },
  { href: '/settings?tab=company', label: 'Settings · Company', group: 'Admin', section: null, cap: 'canManageUsers', inNav: false,
    hint: 'Letterhead, bank details and document footer',
    keywords: 'letterhead address npwp footer' },
  { href: '/settings?tab=banks', label: 'Settings · Banks', group: 'Admin', section: null, cap: 'canManageUsers', inNav: false,
    hint: 'Bank accounts per company, defaults and the bank library',
    keywords: 'bank account rekening default library' },
  { href: '/settings?tab=users', label: 'Settings · Users', group: 'Admin', section: null, cap: 'canManageUsers', inNav: false,
    hint: 'Roles and the sign-up allowlist',
    keywords: 'users roles permissions access allowlist invite' },
  { href: '/import-export', label: 'Import & Export', group: 'Admin', section: null, cap: 'canExportCsv', inNav: true,
    hint: 'Bulk CSV in and out — customers, orders, invoices, receipts',
    keywords: 'data import export csv migration dolibarr bulk upload download backup transfer migrate' },
];

/** The destinations this role can actually open. */
/**
 * THE access rule. The menu, Spotlight and the screens themselves all ask this
 * one function, which is the point: a rule written twice is a rule that drifts,
 * and every way it drifts is a bug someone meets. Either the menu offers a door
 * that throws you out, or it hides a door you were allowed to walk through.
 */
export const destinationAllowed = (perms: RolePermissions | null, d: Destination): boolean => {
  if (!perms) return true;                         // profile still loading
  if (!sectionAllowed(perms, d.section)) return false;
  if (d.cap && !perms[d.cap]) return false;
  if (d.caps && !d.caps.some((c) => !!perms[c])) return false;
  return true;
};

export const destinationsFor = (perms: RolePermissions | null): Destination[] =>
  DESTINATIONS.filter((d) => destinationAllowed(perms, d));

/**
 * What the MENU shows — and it answers "role not known yet" the opposite way
 * to everything else: NOTHING.
 *
 * A page gate that does not yet know the role must wait rather than bounce
 * someone mid-load, so `destinationAllowed` is permissive while `perms` is
 * null. A menu has no such excuse: showing every module and then removing the
 * ones a person may not open tells them what they are missing and looks
 * broken while it happens. A menu that fills in is honest; a menu that empties
 * out is not.
 */
export const menuDestinationsFor = (perms: RolePermissions | null): Destination[] =>
  (perms ? DESTINATIONS.filter((d) => d.inNav && destinationAllowed(perms, d)
    && !(d.navUnlessOpen && canOpenPath(perms, d.navUnlessOpen))) : []);

/**
 * May this role open this path? Screens call this for their own gate, so what
 * the menu shows and what the page admits can never disagree. A path nobody
 * registered is open to any signed-in user — registering it is how it gets a
 * gate, and `lib/access.test.ts` fails the build if a gated page is missing.
 */
export const canOpenPath = (perms: RolePermissions | null, path: string): boolean => {
  const bare = path.split('?')[0];
  const d = DESTINATIONS.find((x) => x.href.split('?')[0] === bare);
  return d ? destinationAllowed(perms, d) : true;
};

/**
 * Is this menu entry the page at `pathname` + `search`? One answer for the
 * menu's highlight, the phone header's page name and the browser tab — before
 * 2026-09-28 the menu had this rule to itself, and the tab titles and phone
 * headers were typed by hand per page, so /banks was "Finance" in the menu
 * and "Banks" on the tab.
 *
 * Entries may carry a query (`/purchasing?tab=lookup`); the path must match
 * (or be a parent of it) and, when the entry names a tab, the tab too. The
 * bare page opens its first tab, so "no tab in the URL" IS that tab.
 */
export const entryMatches = (href: string, pathname: string, search: string): boolean => {
  if (href === '/') return pathname === '/';
  const path = href.split('?')[0];
  if (!(pathname === path || pathname.startsWith(path + '/'))) return false;
  const q = href.includes('?') ? href.slice(href.indexOf('?') + 1) : '';
  if (!q) return true;
  const want = new URLSearchParams(q).get('tab');
  const have = new URLSearchParams(search.replace(/^\?/, '')).get('tab');
  return want === have || (!have && want === FIRST_TAB[path]);
};
/** The tab a tabbed page opens on when the URL names none. */
const FIRST_TAB: Record<string, string> = { '/purchasing': 'catalog', '/settings': 'format' };

/**
 * The label of the entry registered at exactly `href` — for a section's
 * server-rendered <title> (app/<section>/layout.tsx), which has no URL to
 * match and must still say the menu's word, not one of its own.
 */
export const labelOf = (href: string): string => {
  const d = DESTINATIONS.find((x) => x.href === href);
  if (!d) throw new Error(`no menu entry at ${href}`);
  return d.label;
};

/**
 * The page's NAME — the label of the menu entry it is, most specific match
 * first (`/stock/receive` is "Receive Goods", not "Stock"; `/sales/abc` is
 * "Sales Orders"). Null for a page that is no destination (login, 403).
 * Returned in English, like every label here: the caller translates it with
 * the same t() the menu uses, so the two can never read differently.
 */
export const pageLabelFor = (pathname: string, search = ''): string | null => {
  let best: Destination | null = null; let score = -1;
  for (const d of DESTINATIONS) {
    if (!entryMatches(d.href, pathname, search)) continue;
    const s = d.href.split('?')[0].length * 2 + (d.href.includes('?') ? 1 : 0);
    if (s > score) { best = d; score = s; }
  }
  return best?.label ?? null;
};

/**
 * Menu order. The two trading flows lead (that is the business), then the
 * money they move, then what it earned, then the separate EPC product line.
 * Admin is appended by the menu itself, below the daily modules.
 */
export const NAV_GROUP_ORDER = ['Home', 'Purchasing', 'Sales', 'Catalog', 'Finance', 'Insights', 'Projects'] as const;

/**
 * The groups the owner may reorder (Settings › Menu). Home is pinned first —
 * it IS the wordmark's Dashboard — and Admin is pinned last (configuration,
 * not a daily module), so neither is in play. The default order is the one
 * above, minus those two fixed ends.
 */
export const MENU_ORDERABLE_GROUPS = ['Purchasing', 'Sales', 'Catalog', 'Finance', 'Insights', 'Projects'] as const;
export const DEFAULT_MENU_ORDER: string[] = [...MENU_ORDERABLE_GROUPS];

/**
 * Old group names a saved preference might still carry, mapped to today's.
 * Keeps a renamed group in the owner's chosen position instead of dropping it
 * to the end. (Sell → Sales; Analytics → Insights, 2026-08-07.)
 */
const GROUP_ALIASES: Record<string, string> = { Sell: 'Sales', Analytics: 'Insights' };

/**
 * The daily group order to actually render, given the owner's stored
 * preference. Robust by construction: a stored name that is no longer a group
 * is dropped, and a real group the stored list never mentions (a module added
 * after the preference was saved) is appended, so nothing the code ships can
 * silently vanish from the menu. Home always leads; Admin is appended by the
 * menu itself, so it is not part of this list.
 */
export function orderedNavGroups(stored: string[] | null | undefined): string[] {
  const orderable = new Set<string>(MENU_ORDERABLE_GROUPS);
  const seen = new Set<string>();
  const ranked: string[] = [];
  for (const raw of stored ?? []) {
    const g = GROUP_ALIASES[raw] ?? raw;
    if (orderable.has(g) && !seen.has(g)) { ranked.push(g); seen.add(g); }
  }
  for (const g of MENU_ORDERABLE_GROUPS) if (!seen.has(g)) ranked.push(g);
  return ['Home', ...ranked];
}

/**
 * Order a group's entries by the owner's stored preference (Settings › Menu),
 * keyed by `href`. Same reconciliation as the group order: a stored href no
 * longer in the group is dropped, and an entry the stored list never mentions
 * (a module added after the preference was saved) keeps its shipped position
 * at the end — so a saved sub-order can never hide a module either.
 */
export function orderedGroupItems<T extends { href: string }>(items: T[], stored: string[] | null | undefined): T[] {
  const byHref = new Map(items.map((i) => [i.href, i]));
  const seen = new Set<string>();
  const out: T[] = [];
  for (const h of stored ?? []) {
    const it = byHref.get(h);
    if (it && !seen.has(h)) { out.push(it); seen.add(h); }
  }
  for (const it of items) if (!seen.has(it.href)) out.push(it);
  return out;
}
