/**
 * Form configuration type definitions
 * Provides type safety for form fields and configurations
 */

import type React from 'react';

// Field types supported by the form system
export type FieldType = 'text' | 'email' | 'number' | 'date' | 'datetime' | 'textarea' | 'select' | 'rich-select';

// Rich select configuration
export interface RichSelectConfig {
  labelKey: string;
  valueKey: string;
  subLabelKey?: string;
}

/**
 * Browse-time scope for a rich-select.
 *
 * A quote is almost always replaced by one from the SAME supplier, so opening
 * the picker should offer that supplier's quotes — not every quote on file.
 * Typing still searches everything, because "almost always" is not always.
 *
 * `fieldName` is another field in the same form (its current value is the
 * scope); `optionKey` is the key on each option that must match it.
 */
export interface BrowseScope {
  fieldName: string;
  optionKey: string;
  /** Named in the dropdown's footer, e.g. "this supplier". */
  label?: string;
}

// Select option structure
export interface SelectOption {
  val: string | number;
  txt: string;
}

// Base field configuration
export interface FieldConfig {
  name: string;
  label: string;
  type: FieldType;
  req?: boolean; // required
  placeholder?: string;
  default?: string | number;
  suggestions?: string[];
  options?: readonly string[] | SelectOption[] | any[]; // for select/rich-select
  config?: RichSelectConfig; // for rich-select
  /** rich-select only — see BrowseScope: narrows BROWSING, never searching. */
  browseScope?: BrowseScope;
  width?: string; // for batch forms (tailwind class)
  /** Violet border + label: marks fields belonging to a secondary document
      (e.g. the PO fields on the combined quote form). */
  accent?: boolean;
  /** A numeric field that accepts Excel-style "=" formulas, evaluated on blur
      (shared evalCell). Renders as a text input so "=" can be typed. */
  formula?: boolean;
  /** One-line explanation shown as a hover tooltip, so the LABEL can stay
      short (and single-line, which keeps the grid rows aligned). */
  hint?: string;
}

// Form props for SimpleForm
export interface SimpleFormProps {
  title: string;
  fields: FieldConfig[];
  onSubmit: (data: Record<string, any>) => void;
  loading: boolean;
  /** Called on every field change; return a partial record of fields to auto-update. */
  onFieldChange?: (name: string, value: any, current: Record<string, any>) => Partial<Record<string, any>>;
  /** Rendered at the right end of the title row (e.g. a PDF-upload button). */
  headerAction?: React.ReactNode;
  /** Stable localStorage draft key — pass when the visible title varies (e.g. by mode). */
  storageKey?: string;
}

// Parent field configuration for BatchLineItemsForm
export interface ParentFieldConfig {
  name: string;
  label: string;
  options: SelectOption[];
}

// Batch form props
export interface BatchLineItemsFormProps {
  title: string;
  /** Stable localStorage draft key — pass when the visible title varies (e.g. by mode). */
  storageKey?: string;
  parentField?: ParentFieldConfig;
  itemFields: FieldConfig[];
  stickyFields?: string[];
  onSubmit: (items: Record<string, any>[]) => void;
  loading: boolean;
  formId?: string;
  enablePdfUpload?: boolean;
  enableQuoteImport?: boolean;
  allQuoteItems?: any[];
  allQuotes?: any[];
  allPurchases?: any[];
  components?: any[];
  gridLayout?: boolean;
  /** Pre-select a parent on mount/change (e.g. after creating a quote/PO). */
  defaultParentId?: string;
  /** Called whenever the parent (e.g. PO) selection changes. */
  onParentChange?: (id: string) => void;
  /** Values applied to the draft whenever the parent selection changes. Keys in this object overwrite any existing draft value for those fields. */
  fieldDefaultsOnParentChange?: Record<string, any>;
}

// Field renderer props
export interface FieldRendererProps {
  field: FieldConfig;
  value: any;
  onChange: (name: string, value: any) => void;
  formId?: string;
}

// Table column configuration
export interface TableColumn<T = any> {
  key: string;
  label: string;
  render?: (row: T) => React.ReactNode | string;
}

// Searchable table props
export interface SearchableTableProps<T = any> {
  title: string;
  data: T[];
  columns: TableColumn<T>[];
  isLoading?: boolean;
}

// Toast notification types
export type ToastType = 'success' | 'error' | 'info';

export interface Toast {
  id: string;
  type: ToastType;
  message: string;
  duration?: number; // in milliseconds
}

// Tab types
export type Tab = 'catalog' | 'quoting' | 'ordering' | 'financials' | 'history' | 'database' | 'market-intel' | 'lookup' | 'progress' | 'shipments';

// Menu item configuration
export interface MenuItem {
  id: Tab;
  label: string;
  icon: string;
  color?: string;
  activeColor?: string;
}
