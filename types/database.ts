/**
 * Database entity type definitions
 * Provides type safety for Supabase queries and responses
 */

import type { SourceFields, LineContext } from '../lib/dealContext';
import type {
  Currency,
  ProductCategory,
  MethodOfShipment,
  PriceQuotesStatus,
  ProformaStatus,
  PurchasesStatus,
  LeadTime,
  CompetitorPriceType,
  CompetitorSourceType,
  CompetitorConfidence,
  ComponentLinkType,
} from '../constants/enums';

// Unified cost category type (replaces PaymentCategory + LandedCostsType)
export type POCostCategory =
  // Payment categories
  | 'down_payment'
  | 'balance_payment'
  | 'additional_balance_payment'
  | 'overpayment_credit'
  // Bank fee categories
  | 'full_amount_bank_fee'
  | 'telex_bank_fee'
  | 'value_today_bank_fee'
  | 'admin_bank_fee'
  | 'inter_bank_transfer_fee'
  // Landed cost categories
  | 'local_import_duty'
  | 'local_vat'
  | 'local_income_tax'
  // Third-party freight billed separately from the supplier's invoice. Part of
  // landed cost, so it lands in TUC like any other non-tax cost.
  | 'freight_cost'
  | 'local_delivery'
  | 'demurrage_fee'
  | 'penalty_fee'
  | 'dhl_advance_payment_fee'
  | 'local_import_tax';

// Base entity with common fields
export interface BaseEntity {
  created_at?: string;
  updated_at?: string;
}

// 1.0 Companies
export interface Company extends BaseEntity {
  company_id: string; // UUID
  legal_name: string;
}

// 2.0 Suppliers
export interface Supplier extends BaseEntity {
  supplier_id: string; // UUID
  supplier_name: string;
  supplier_code?: string;
  location?: string;
  primary_contact_email?: string;
  payment_terms_default?: string;
  supplier_bank_details?: string;
}

// 3.0 Components
export interface Component extends BaseEntity {
  component_id: string; // UUID
  supplier_model: string;
  internal_description: string;
  brand?: string;
  category?: ProductCategory;
  specifications?: Record<string, any>;
  selling_price_idr?: number | null;
  datasheet_url?: string | null;
  norm_value?: number | null; // Normalized capacity in category's canonical unit (Wp, W, Ah, m, etc.)
  unit?: string | null;       // Default selling unit (pcs, set, meter, Wp…) — referenced by Quotes
  warranty?: string | null;   // Legacy free-text warranty (display fallback)
  warranty_value?: number | null;      // PRODUCT warranty — the claimable clock After Sales runs on
  warranty_unit?: string | null;       // 'years' (UI default) | 'months' | 'days'
  perf_warranty_value?: number | null; // PERFORMANCE warranty (PV output guarantee) — informational
  perf_warranty_unit?: string | null;
  show_tuc_in_quotes?: boolean;        // legacy boolean, superseded by quote_cost_mode
  quote_cost_mode?: 'tuc' | 'buffered' | 'hidden'; // what Project Quotes show as cost (default 'buffered' = Cost Basis)
  quote_cost_buffer_pct?: number | null;           // per-item buffer override; NULL = global app_settings value
  /**
   * Which margin band this item is SUPPOSED to earn — `21.2_margin_profiles`.
   * NULL is "Unclassified" and means exactly that: not a silent default into
   * either tier (the owner's acceptance criterion, 2026-08-27).
   */
  margin_profile_id?: string | null;
  /**
   * When the item was archived; NULL means active. Archiving hides an item
   * from the working lists WITHOUT deleting it — a deleted item takes its
   * purchase history, stock movements and quote lines with it, and those are
   * the record of what the business did.
   */
  archived_at?: string | null;
  archived_by_email?: string | null;
}

// 4.0 Price Quotes
export interface PriceQuote extends BaseEntity, SourceFields {
  quote_id: number;
  supplier_id: string; // UUID — matches 2.0_suppliers.supplier_id
  company_id: string;  // UUID — matches 1.0_companies.company_id
  quote_date: string;
  pi_number?: string;
  currency: Currency;
  total_value: number;
  status?: PriceQuotesStatus;
  estimated_lead_time_days?: LeadTime;
  replaces_quote_id?: number;
  document_url?: string | null;
  /** Supplier-quoted international freight — carried onto the PO when raised. */
  freight_charges_intl?: number | null;
}

// 4.1 Price Quote Line Items
export interface PriceQuoteLineItem extends BaseEntity, LineContext {
  quote_line_id: number;
  quote_id: number;
  component_id: string; // UUID
  supplier_description?: string;
  quantity: number;
  unit_price: number;
  currency: Currency;
  /** Display order within the quote, set by dragging in Deal Lookup.
   *  NULL on every line that has never been ordered — those sort last. */
  sort_order?: number | null;
}

// 5.0 Proforma Invoices
export interface ProformaInvoice extends BaseEntity {
  pi_id: number;
  quote_id?: number;
  pi_number: string;
  pi_date: string;
  status?: ProformaStatus;
  replaces_pi_id?: number;
}

// 6.0 Purchases (Purchase Orders)
export interface PurchaseOrder extends BaseEntity, SourceFields {
  po_id: number;
  po_number: string;
  po_date: string;
  incoterms?: string;
  method_of_shipment?: MethodOfShipment;
  currency: Currency;
  exchange_rate?: number;
  total_value?: number;
  payment_terms?: string;
  freight_charges_intl?: number;
  estimated_delivery_date?: string;
  actual_delivery_date?: string;
  actual_received_date?: string;
  status?: PurchasesStatus;
  replaces_po_id?: number;
  // Direct supplier/company reference (for POs with no linked quote)
  supplier_id?: string; // UUID — matches 2.0_suppliers.supplier_id
  company_id?: string;  // UUID — matches 1.0_companies.company_id
  // Proforma Invoice fields (merged from 5.0_proforma_invoices)
  pi_number?: string;
  pi_date?: string;
  pi_status?: ProformaStatus;
  quote_id?: number;
  document_url?: string | null;
  // Progress board (2026-08-29). The other five milestones are DERIVED from
  // payments and documents — see lib/poProgress.ts — and deliberately not
  // stored, so the board cannot disagree with the ledger.
  track_progress?: boolean | null;
  docs_checked_at?: string | null;
  hard_copy_received_at?: string | null;
  /** Shipping documents received (Deal Lookup journey, migrations/po_documents.sql). */
  ci_received_at?: string | null;
  pl_received_at?: string | null;
}

// 6.1 Purchase Line Items
export interface PurchaseLineItem extends BaseEntity, LineContext {
  po_line_item_id: number;
  po_id: number;
  component_id: string; // UUID
  supplier_description?: string;
  quantity: number;
  unit_cost: number;
  currency: Currency;
  /** Display order within the PO, set by dragging in Deal Lookup.
   *  NULL on every line that has never been ordered — those sort last. */
  sort_order?: number | null;
}

// payment_batches: one row per bank wire / remittance (may cover multiple POs)
export interface PaymentBatch extends BaseEntity {
  batch_id: string;       // UUID
  batch_date: string;
  total_amount: number;
  currency: Currency;
  bank_reference?: string;
  notes?: string;
}

// Unified PO Costs (replaces 7.0 Payment Details + 7.1 Landed Costs)
export interface POCost extends BaseEntity {
  cost_id: string;
  po_id: number;
  cost_category: POCostCategory;
  amount: number;
  currency: Currency;
  exchange_rate?: number;  // actual bank rate on payment date (overrides PO rate for FX variance)
  payment_date?: string;
  notes?: string;
  batch_id?: string;      // FK → payment_batches (set when part of a multi-PO remittance)
  bank_account_id?: string | null;  // FK → 41.0_bank_accounts (which account the money left)
}

// 7.0 Competitor Prices (Market Intelligence)
export interface CompetitorPrice extends BaseEntity {
  competitor_price_id: string;        // UUID
  // Competitor product
  competitor_brand?: string;
  competitor_model?: string;
  competitor_description?: string;
  category?: ProductCategory;
  capacity_w?: number;                // Wp or kWh — enables price-per-unit normalisation
  // Price
  unit_price: number;
  currency: Currency;
  min_quantity?: number;              // Volume threshold for this price
  incoterms?: string;
  price_type?: CompetitorPriceType;
  // Our reference component
  component_id?: string;              // FK → 3.0_components
  // Source
  source_type?: CompetitorSourceType;
  source_name?: string;
  source_url?: string;
  region?: string;
  // Dates
  observed_at: string;                // Manually editable; when the price was seen
  valid_until?: string;
  // Analysis
  confidence?: CompetitorConfidence;
  notes?: string;
}

// 8.0 Component Links (cross-reference / equivalent model registry)
export interface ComponentLink extends BaseEntity {
  link_id: string;            // UUID
  component_id_a: string;     // UUID (smaller UUID — always store normalized)
  component_id_b: string;     // UUID (larger UUID)
  link_type: ComponentLinkType;
  normalization_unit?: string | null;  // 'Wp' | 'kWh' | 'kW' | 'Ah' | 'kg' | 'unit' | custom
  norm_value_a?: number | null;        // spec value for component_a (e.g. 550 Wp)
  norm_value_b?: number | null;        // spec value for component_b (e.g. 715 Wp)
  notes?: string | null;
}

// Purchase History
export interface PurchaseHistory extends BaseEntity {
  history_id: number;
  po_date?: string;
  po_number?: string;
  supplier_id?: string; // UUID
  component_id?: string; // UUID
  brand?: string;
  description?: string;
  quantity?: number;
  unit_cost?: number;
  currency?: Currency;
}

// Quote History
export interface QuoteHistory extends BaseEntity {
  history_id: number;
  quote_date?: string;
  quote_number?: string;
  supplier_id?: string; // UUID
  component_id?: string; // UUID
  brand?: string;
  description?: string;
  quantity?: number;
  unit_cost?: number;
  currency?: Currency;
}

// Component field-level audit log
export interface ComponentHistoryEntry {
  id: string;
  component_id: string;
  field_name: string;
  old_value: string | null;
  new_value: string | null;
  changed_at: string;
}

// 9.0 Exchange Rate History
export interface ExchangeRateHistory extends BaseEntity {
  rate_id: string;
  po_id: string;
  supplier_id: string;
  currency: string;
  quoted_amount_foreign: number;
  paid_amount_idr: number;
  implied_rate: number;
  payment_date: string;
  notes?: string;
}

// Aggregated data structures
export interface DatabaseData {
  companies: Company[];
  suppliers: Supplier[];
  components: Component[];
  quotes: PriceQuote[];
  quoteItems: PriceQuoteLineItem[];
  pis: ProformaInvoice[];
  pos: PurchaseOrder[];
  poItems: PurchaseLineItem[];
  poCosts: POCost[];
  poHistory: PurchaseHistory[];
  quoteHistory: QuoteHistory[];
  competitorPrices: CompetitorPrice[];
  componentHistory: ComponentHistoryEntry[];
  componentLinks: ComponentLink[];
  exchangeRates?: ExchangeRateHistory[];
  /** The company exchange rates, as their log (9.1_fx_benchmark_rates; buy side only). */
  fxBenchmarks?: { benchmark_id: number; currency: string; rate: number; note?: string | null; set_at: string; set_by_email?: string | null }[];
}

// Autocomplete suggestions structure
export interface Suggestions {
  brands: string[];
  locations: string[];
  paymentTerms: string[];
  incoterms: string[];
  modelSkus: string[];
  descriptions: string[];
  supplierNames: string[];
  poNumbers: string[];
  quoteNumbers: string[];
}
