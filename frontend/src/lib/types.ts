// Hand-written mirrors of backend/models/schemas.py — keep in sync.
export type Role = "admin" | "caixa" | "garcom" | "cozinha";
export type Station = string; // environment key (ambiente de produção)
export interface Environment { id: string; key: string; name: string; auto_print: boolean; sort: number }
export type EnvironmentIn = Omit<Environment, "id" | "key">;
export type Unit = "kg" | "g" | "L" | "ml" | "un";
export type PayMethod = string; // builtin key or a custom payment method key
export type Source = "pdv" | "mesa" | "cardapio" | "ifood" | "99food" | "keeta" | "site";
export type DeliveryStatus = "pendente" | "aceito" | "preparo" | "saiu" | "entregue" | "recusado";

export type Employment = "efetivo" | "temporario" | "freelancer";
export interface WorkShift { weekday: number; start: string; end: string }
export interface WorkAccess {
  employment: Employment;
  starts_at?: string | null;
  ends_at?: string | null;
  shifts: WorkShift[];
}

export interface Employee {
  id: string;
  name: string;
  role: Role;
  phone: string;
  cpf: string;
  cnpj: string;
  commission_pct: number;
  username?: string | null;
  work_access?: WorkAccess | null;
  can_cancel: boolean;
  active: boolean;
  created_at: string;
}
export interface EmployeeIn {
  work_access?: WorkAccess | null;
  username?: string;
  password?: string;
  name: string;
  role: Role;
  phone: string;
  cpf: string;
  cnpj: string;
  commission_pct: number;
  pin?: string;
  can_cancel: boolean;
  active: boolean;
}
export interface Profile { id: string; username?: string | null; name: string; role: Role; pin_enabled?: boolean }

export interface Category { id: string; name: string; station: Station; sort: number }
export type CategoryIn = Omit<Category, "id">;
export interface OptionChoice { name: string; price: number; product_id?: string | null; component_qty?: number }
export interface OptionGroup { kind?: "complemento" | "pergunta"; name: string; required: boolean; multi: boolean; choices: OptionChoice[] }
export interface ChosenOption { group: string; name: string }
export interface RecipeItem { ingredient_id: string; qty: number }
export type ProductChannel = "caixa" | "comanda" | "qr" | "delivery";
export interface Product {
  id: string;
  name: string;
  description: string;
  category_id: string;
  price: number;
  code: string;
  barcode?: string;
  image: string;
  sale_unit?: "un" | "kg" | "L";
  stock_ingredient_id?: string | null;
  channels?: ProductChannel[];
  active: boolean;
  recipe: RecipeItem[];
  cost_price: number;
  options: OptionGroup[];
  route_components?: boolean;
  station: string; // "" = environment of the category
  print_ticket: boolean;
  cost: number;
  margin_pct: number;
}
export type ProductIn = Omit<Product, "id" | "cost" | "margin_pct">;

export interface Ingredient {
  id: string;
  name: string;
  unit: Unit;
  stock: number;
  min_stock: number;
  max_stock?: number | null;
  block_negative_stock?: boolean;
  cost_per_unit: number;
  units_per_kg?: number;
  updated_at: string;
}
export type IngredientIn = Omit<Ingredient, "id" | "updated_at">;
export interface StockMove {
  id: string;
  ingredient_id: string;
  ingredient_name: string;
  type: "entrada" | "saida" | "ajuste" | "venda" | "estorno" | "perda";
  reason?: string;
  cost_total?: number;
  qty: number;
  note: string;
  by_name: string;
  created_at: string;
}

export interface Customer { name: string; phone: string; address: string; cpf: string }
export interface OrderItem {
  id: string;
  product_id: string;
  name: string;
  qty: number;
  sale_unit?: "un" | "kg" | "L";
  unit_price: number;
  unit_cost: number;
  notes: string;
  station: Station;
  options: string[];
  option_products: string[];
  print_ticket: boolean;
  cancelled: boolean;
  cancel_reason: string;
  customer_name?: string;
  ordered_by?: string;
  ordered_at?: string | null;
}
export interface OrderItemIn { product_id: string; qty: number; notes: string; options?: ChosenOption[] }
export type CardBrand = "visa" | "mastercard" | "elo";
export interface Payment { method: PayMethod; amount: number; brand?: CardBrand | null; details?: { note: string; reference: string; pix_key_label: string; pix_received: boolean; pos_terminal?: string; authorization_code?: string; nsu?: string; acquirer?: string; installments?: number } }
export interface Refund { item_name: string; amount: number; method: string; brand: string | null; reason: string; by_name: string; at: string }
export interface Order {
  id: string;
  number: number;
  channel: "balcao" | "mesa" | "delivery";
  source: Source;
  table_id: string | null;
  table_number: number | null;
  table_label: string;
  customer: Customer;
  registered_customer_id?: string | null;
  registered_customer_name?: string;
  items: OrderItem[];
  status: "aberto" | "em_quitacao" | "pago" | "cancelado";
  parent_order_id?: string | null;
  bill_share_id?: string | null;
  bill_balance_cents?: number | null;
  closed_by_partial_payments?: boolean;
  delivery_status: DeliveryStatus | null;
  subtotal: number;
  discount: number;
  service_fee: number;
  delivery_fee: number;
  total: number;
  payments: Payment[];
  change: number;
  pay_on_delivery: string | null;
  marketplace_fee: number;
  cmv: number;
  waiter_id: string | null;
  waiter_name: string;
  cash_session_id: string | null;
  invoice_id: string | null;
  client_ref: string | null;
  created_at: string;
  paid_at: string | null;
  refunds: Refund[];
  fiado_customer_id: string | null;
  refunded_total: number;
  cancel_reason: string;
  cancelled_by: string;
  cancelled_at: string | null;
}
export interface PayIn {
  payments: Payment[];
  discount: number;
  discount_reason?: string;
  service_pct: number;
  emit_invoice: boolean;
  doc_type: "nfce" | "nfe";
  customer_cpf: string;
  fiado_customer_id?: string | null;
}
export interface QuickSaleIn extends PayIn {
  expected_subtotal_cents?: number;
  expected_cash_session_id?: string;
  sync_context?: { establishment_id: string; server_id: string; operator_id: string };
  client_ref: string;
  items: OrderItemIn[];
  customer_name: string;
  send_to_kitchen: boolean;
}
export interface SaleResult { order: Order; invoice: Invoice | null }

export interface KitchenItem { name: string; qty: number; notes: string; station: Station; options: string[]; print_ticket: boolean; customer_name?: string }
export type PrintOutcome = "spooler_accepted" | "operator_confirmed" | "indeterminate";
export interface PrintAttempt {
  id: string;
  station: string;
  actor_id: string;
  started_at: string;
  finished_at: string | null;
  state: "processing" | PrintOutcome;
}
export interface KitchenTicket {
  id: string;
  order_id: string;
  order_number: number;
  label: string;
  source: Source;
  items: KitchenItem[];
  status: "novo" | "preparo" | "pronto" | "entregue";
  cancelled_at?: string | null;
  printed: string[];
  print_attempts?: PrintAttempt[];
  created_at: string;
  updated_at: string;
}

export interface Table {
  id: string;
  number: number;
  kind: "mesa" | "comanda";
  name: string;
  seats: number;
  status: "livre" | "ocupada" | "conta" | "reservada";
  customer_name: string;
  people: number;
  customers?: string[];
  waiter_id: string | null;
  waiter_name: string;
  order_id: string | null;
  opened_at: string | null;
  call: "" | "garcom" | "conta";
  total: number;
}

export interface InvoiceItem { name: string; qty: number; unit_price: number }
export interface Invoice {
  id: string;
  number: number;
  series: number;
  doc_type: "nfce" | "nfe";
  access_key: string;
  protocol: string;
  status: "autorizada" | "cancelada";
  order_id: string;
  order_number: number;
  total: number;
  items: InvoiceItem[];
  payments: Payment[];
  customer_cpf: string;
  emitted_at: string;
}

export interface CashMovement { type: "sangria" | "suprimento"; amount: number; note: string; by_name: string; at: string }
export interface CashSession {
  refund_adjustments?: Array<{ id: string; order_id: string; source_cash_session_id: string; by_name: string; at: string; reason: string; totals_by_method: Record<string, number> }>;
  opened_by_id?: string | null;
  financial_revision?: number;
  id: string;
  opened_by_name: string;
  opened_at: string;
  opening_amount: number;
  opening_note?: string;
  closing_note?: string;
  status: "aberto" | "fechado";
  closed_at: string | null;
  closed_by_name: string;
  counted_amount: number | null;
  expected_cash: number;
  difference: number;
  movements: CashMovement[];
  totals_by_method: Record<string, number>;
  sales_count: number;
  sales_total: number;
}

export type ExpenseCat = "aluguel" | "salarios" | "energia" | "agua" | "marketing" | "manutencao" | "impostos" | "outros";
export interface Expense { id: string; description: string; category: ExpenseCat; amount: number; date: string; created_at: string }
export interface NamedValue { name: string; value: number }
export interface TopProduct { name: string; qty: number; revenue: number }
export interface Dashboard {
  date: string;
  revenue_today: number;
  orders_today: number;
  avg_ticket: number;
  open_tables: number;
  total_tables: number;
  kitchen_pending: number;
  delivery_pending: number;
  low_stock: Ingredient[];
  sales_by_hour: NamedValue[];
  by_payment: NamedValue[];
  by_channel: NamedValue[];
  top_products: TopProduct[];
  last7: NamedValue[];
  cash_open: boolean;
}
export interface Commission { employee_id: string; name: string; sales: number; pct: number; commission: number }
export interface Dre {
  start: string;
  end: string;
  gross_revenue: number;
  discounts: number;
  marketplace_fees: number;
  card_fees: number;
  taxes: number;
  net_revenue: number;
  cmv: number;
  gross_profit: number;
  commissions: number;
  expenses: number;
  expenses_by_category: NamedValue[];
  net_profit: number;
  margin_pct: number;
  orders: number;
  by_payment: NamedValue[];
  by_source: NamedValue[];
  daily: NamedValue[];
  top_products: TopProduct[];
  commission_list: Commission[];
  other_revenue: number;
  bills_paid: number;
}

export interface PublicMenu { restaurant: string; categories: Category[]; products: Product[] }
export interface PublicDeliveryIn {
  items: OrderItemIn[];
  customer: Customer;
  payment_method: "dinheiro" | "credito" | "debito" | "pix";
  change_for: number;
}
export interface PublicTable { id: string; number: number; label: string; status: string; total: number; items: { id?: string; name: string; qty: number; unit_price: number }[] }
export interface TableIn { number: number; kind: "mesa" | "comanda"; name: string; seats: number }
export interface PublicOrderStatus {
  id: string;
  number: number;
  delivery_status: string | null;
  total: number;
  items: OrderItem[];
  created_at: string;
}
export interface FiadoCustomer { id: string; name: string; phone: string; cpf: string; cnpj: string; email: string; address: string; notes: string; credit_limit: number; balance: number; created_at: string }
export type FiadoCustomerIn = Pick<FiadoCustomer, "name" | "phone" | "cpf" | "cnpj" | "credit_limit"> & Partial<Pick<FiadoCustomer, "email" | "address" | "notes">>;
export interface Supplier { id: string; name: string; doc: string; cpf: string; cnpj: string; phone: string; email: string; contact: string; address: string; supplies: string; notes: string; created_at: string }
export type SupplierIn = Omit<Supplier, "id" | "created_at">;
export interface BulkDeleteIn { ids: string[] }
export interface CustomerMove {
  id: string; customer_id: string; type: "compra" | "pagamento" | "estorno"; amount: number; order_number: number | null;
  method: string; brand: string | null; note: string; by_name: string; cash_session_id: string | null; at: string; balance_after?: number | null; reverses_id?: string | null;
}
export interface CardFees { fees: Record<string, number> }
export type PrinterPurpose = string; // "caixa" or an environment key
export interface Printer { id: string; name: string; purpose: PrinterPurpose; paper: "58mm" | "80mm" | "A4"; ip: string; device_name: string; copies: number; active: boolean; economic?: boolean }
export type PrinterIn = Omit<Printer, "id">;
export interface GeneralSettings { company_name: string; trade_name: string; logo_url: string; cnpj: string; ie: string; city: string; receipt_footer: string; alert_phone: string; pix_key: string; pix_extra_keys?: string[]; card_brands?: CardBrand[]; pix_holder: string; phone: string; address: string }
export interface OptionRank { group: string; name: string; qty: number; products: string[] }
export interface RestoreIn { data: Record<string, unknown[]>; data_sha256?: string }
export interface RestoreOut { ok: boolean; counts: Record<string, number>; message: string }
export interface OkOut { ok: boolean; message: string }
export interface DriveBackupInfo { at: string | null; ok: boolean; file_name: string; size_kb: number; trigger: string; error: string }
export interface DriveStatus { configured: boolean; connected: boolean; email: string; auto: boolean; folder_name: string; last: DriveBackupInfo | null; history: DriveBackupInfo[] }
export interface DriveSettingsIn { auto: boolean }
export interface AuthUrlOut { authorization_url: string }
export type SelfTestStatus = "ok" | "aviso" | "falha";
export interface SelfTestCheck { key: string; label: string; status: SelfTestStatus; detail: string; fix: string }
export interface SelfTestResult { at: string; by_name: string; ok: number; warnings: number; failures: number; checks: SelfTestCheck[] }
export type BillKind = "pagar" | "receber";
export interface AccountCategory { id: string; name: string; kind: BillKind }
export type AccountCategoryIn = Omit<AccountCategory, "id">;
export interface Bill { fixed_cost?: boolean; establishment?: string; cost_center?: string; id: string; kind: BillKind; description: string; category_id: string; category_name: string; party: string; amount: number; due_date: string; status: "aberto" | "pago" | "cancelado"; paid_date: string | null; paid_amount: number; payment_method: string; notes: string; created_by: string; created_at: string }
export interface BillIn { fixed_cost?: boolean; client_ref?: string; establishment?: string; cost_center?: string; kind: BillKind; description: string; category_id: string; party: string; amount: number; due_date: string; notes: string; repeat_months: number }
export interface BillPayIn { paid_date: string; paid_amount: number; payment_method: string }
export interface BillSummary { pagar_aberto: number; pagar_vencido: number; pagar_hoje: number; receber_aberto: number; receber_vencido: number; fiado_aberto: number }
export interface PaymentMethodCfg { id: string; key: string; name: string; kind: "dinheiro" | "cartao" | "pix" | "fiado" | "outro"; fee_pct: number; active: boolean; builtin: boolean; sort: number }
export interface PaymentMethodIn { name: string; fee_pct: number; active: boolean; sort: number }
export interface ServerBackupInfo { id: string; at: string; trigger: string; size_kb: number; by_name: string }
export interface LocalBackupSettings { auto: boolean; keep: number }
export interface BillAlerts { today: string; tomorrow_date: string; overdue: Bill[]; due_today: Bill[]; due_tomorrow: Bill[]; alert_phone: string }
