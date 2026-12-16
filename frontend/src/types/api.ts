export type OrganizationRole = 'owner' | 'admin' | 'finance' | 'read_only';

export type OnboardingStepKey =
  | 'company_profile'
  | 'data_ingest'
  | 'collection_policy'
  | 'first_approval'
  | 'completed';

export type Permission =
  | 'org.delete'
  | 'billing.manage'
  | 'org.settings.write'
  | 'team.manage'
  | 'integrations.manage'
  | 'collections.rules.write'
  | 'customers.write'
  | 'invoices.write'
  | 'invoices.import'
  | 'payments.record'
  | 'payments.reverse'
  | 'collections.approve'
  | 'collections.send'
  | 'disputes.manage'
  | 'dashboard.view'
  | 'customers.view'
  | 'invoices.view'
  | 'audit.view';

export interface User {
  id: number;
  name: string;
  email: string;
  job_title?: string | null;
  avatar_url?: string | null;
  email_verified_at?: string | null;
  terms_accepted_at?: string | null;
  last_login_at?: string | null;
  is_super_admin?: boolean;
}

export interface OrganizationMembershipSummary {
  id: number;
  name: string;
  slug: string;
  role: OrganizationRole;
  onboarding_step?: OnboardingStepKey;
  permissions: Permission[];
}

export interface OrganizationDetail {
  id: number;
  name: string;
  slug?: string;
  business_type: string | null;
  country: string | null;
  timezone: string;
  default_currency: string;
  onboarding_step?: OnboardingStepKey;
  onboarding_completed_at?: string | null;
  has_sample_data?: boolean;
  sender_name: string | null;
  reply_to_email: string | null;
}

export interface OnboardingStepItem {
  key: OnboardingStepKey;
  label: string;
  required: boolean;
  completed: boolean;
}

export interface OnboardingStateResponse {
  onboarding: {
    current_step: OnboardingStepKey;
    is_completed: boolean;
    completed_at: string | null;
    has_sample_data: boolean;
    steps: OnboardingStepItem[];
  };
  organization: OrganizationDetail;
}

export interface PlanItem {
  code: string;
  name: string;
  monthly_price_cents: number;
  currency: string;
  entitlements: Record<string, number | boolean | string>;
}

export interface BillingUsage {
  active_invoices_used: number;
  max_active_invoices: number;
  team_seats_used: number;
  max_team_seats: number;
  ai_credits_used: number;
  monthly_ai_credits: number;
}

export interface EntitlementsResponse {
  billing_driver?: string;
  subscription: {
    plan_code: string | null;
    plan_name: string | null;
    monthly_price_cents?: number;
    currency?: string;
    status: string;
    billing_period: string;
    provider?: string;
    current_period_end: string | null;
    cancel_at_period_end?: boolean;
    grace_period_ends_at?: string | null;
  } | null;
  entitlements: Record<string, number | boolean | string>;
  usage?: BillingUsage;
}

export interface TeamMember {
  user_id: number;
  name: string | null;
  email: string | null;
  role: OrganizationRole;
  joined_at: string | null;
  job_title?: string | null;
  avatar_url?: string | null;
  last_login_at: string | null;
}

export interface TeamInvitation {
  id: number;
  email: string;
  role: OrganizationRole;
  expires_at: string;
  invite_token?: string;
  invite_url?: string;
  created_at?: string | null;
}

export interface TeamResponse {
  members: TeamMember[];
  invitations: TeamInvitation[];
  roles_matrix?: RoleMatrixEntry[];
}

export type InvoiceStatus =
  | 'draft'
  | 'open'
  | 'partially_paid'
  | 'paid'
  | 'overdue'
  | 'disputed'
  | 'cancelled'
  | 'written_off';

export interface PaginationMeta {
  current_page: number;
  last_page: number;
  per_page: number;
  total: number;
}

export interface AgingBucket {
  key: string;
  label: string;
  count: number;
  amount: string;
  share_percent: number;
}

export interface TopOverdueInvoice {
  id: number;
  invoice_number: string;
  customer_id: number;
  customer_name: string;
  collections_paused: boolean;
  currency: string;
  outstanding_amount: string;
  due_date: string;
  days_overdue: number;
  status: InvoiceStatus;
}

export interface RecentAuditItem {
  id: number;
  action: string;
  entity_type: string;
  entity_id: number | null;
  actor_name: string;
  created_at: string | null;
}

export interface DashboardSummaryResponse {
  currency: string;
  timezone: string;
  as_of_date: string;
  kpis: {
    total_outstanding: string;
    total_overdue: string;
    collected_this_month: string;
    open_invoice_count: number;
    overdue_invoice_count: number;
    disputed_invoice_count: number;
    active_customer_count: number;
    active_promises_count: number;
    active_promises_amount: string;
    broken_promises_count: number;
    pending_collection_tasks_count: number;
  };
  currency_breakdown: { currency: string; outstanding_amount: string }[];
  aging_buckets: AgingBucket[];
  top_overdue_invoices: TopOverdueInvoice[];
  recent_activity: RecentAuditItem[];
  quickstart: {
    has_invoices: boolean;
    has_generated_draft: boolean;
    has_recorded_payment: boolean;
    has_payment_instructions: boolean;
    has_sample_data: boolean;
  };
}

export interface CustomerListItem {
  id: number;
  company_name: string;
  contact_name: string | null;
  email: string | null;
  phone: string | null;
  currency: string;
  payment_terms_days: number;
  collections_paused: boolean;
  pause_reason: string | null;
  open_invoices_count: number;
  overdue_invoices_count: number;
  outstanding_balance: string;
}

export interface CustomerDetail {
  id: number;
  company_name: string;
  contact_name: string | null;
  email: string | null;
  phone: string | null;
  billing_address: string | null;
  currency: string;
  payment_terms_days: number;
  collections_paused: boolean;
  pause_reason: string | null;
  notes: string | null;
  outstanding_balance?: string;
}

export interface CustomerInvoiceRow {
  id: number;
  invoice_number: string;
  issue_date: string;
  due_date: string;
  currency: string;
  total_amount: string;
  paid_amount: string;
  outstanding_amount: string;
  status: InvoiceStatus;
  days_overdue: number;
}

export interface CustomerShowResponse {
  customer: CustomerDetail;
  invoices: CustomerInvoiceRow[];
}

export interface InvoiceItem {
  id: number;
  customer_id: number;
  customer: {
    id: number;
    company_name: string;
    email: string | null;
    collections_paused: boolean;
  } | null;
  invoice_number: string;
  external_reference: string | null;
  issue_date: string;
  due_date: string;
  currency: string;
  total_amount: string;
  paid_amount: string;
  outstanding_amount: string;
  status: InvoiceStatus;
  days_overdue: number;
  collections_paused_until: string | null;
  description: string | null;
  source: string;
}

export interface PaymentLedgerItem {
  id: number;
  entry_type: 'payment' | 'reversal' | 'adjustment';
  reversed_payment_id: number | null;
  is_reversed: boolean;
  amount: string;
  currency: string;
  payment_date: string;
  reference: string | null;
  source: string;
  notes: string | null;
  recorded_by: string;
  created_at: string;
  has_receipt?: boolean;
  receipt_name?: string | null;
}

export interface InvoiceShowResponse {
  invoice: InvoiceItem;
  payments: PaymentLedgerItem[];
  
}

export type ImportBatchStatus =
  | 'pending'
  | 'previewed'
  | 'processing'
  | 'completed'
  | 'failed'
  | 'reverted';

export type CsvMappingField =
  | 'invoice_number'
  | 'customer_name'
  | 'customer_email'
  | 'issue_date'
  | 'due_date'
  | 'total_amount'
  | 'currency'
  | 'external_reference'
  | 'description';

export type CsvColumnMapping = Record<CsvMappingField, string | null>;

export interface ImportBatchSummary {
  id: number;
  filename: string;
  status: ImportBatchStatus;
  total_rows: number;
  imported_rows?: number;
  skipped_rows?: number;
  failed_rows?: number;
  uploaded_by?: string;
  committed_at?: string | null;
  reverted_at?: string | null;
  created_at?: string | null;
}

export interface ImportUploadResponse {
  batch: ImportBatchSummary;
  headers: string[];
  sample_rows: Record<string, string>[];
  suggested_mapping: CsvColumnMapping;
}

export interface ImportPreviewSummary {
  total_rows: number;
  valid_rows: number;
  skipped_rows: number;
  failed_rows: number;
  active_quota_remaining: number;
  exceeds_quota: boolean;
}

export interface ImportPreviewRow {
  row: number;
  invoice_number: string;
  customer_name: string;
  customer_email: string | null;
  issue_date: string;
  due_date: string;
  total_amount: string;
  total_amount_display: string;
  currency: string;
  external_reference: string | null;
  description: string | null;
}

export interface ImportIssue {
  row: number;
  type: 'error' | 'skipped';
  field: string;
  message: string;
}

export interface ImportPreviewResponse {
  batch: ImportBatchSummary;
  summary: ImportPreviewSummary;
  preview_rows: ImportPreviewRow[];
  errors: ImportIssue[];
}

export type CollectionTone = 'friendly' | 'professional' | 'firm' | 'escalation';

export type CollectionTaskStatus =
  | 'pending_draft'
  | 'pending_approval'
  | 'approved'
  | 'sent'
  | 'skipped'
  | 'suppressed'
  | 'failed';

export type PaymentPromiseStatus = 'active' | 'kept' | 'broken' | 'cancelled';

export type DisputeStatus = 'open' | 'under_review' | 'resolved' | 'dismissed';

export type DisputeReason =
  | 'pricing_mismatch'
  | 'missing_po'
  | 'service_quality'
  | 'already_paid'
  | 'other';

export interface CollectionRuleItem {
  id: number;
  name: string;
  trigger_days_offset: number;
  tone: CollectionTone;
  channel: string;
  requires_approval: boolean;
  is_active: boolean;
  sort_order: number;
}

export interface CollectionTaskItem {
  id: number;
  invoice_id: number;
  invoice_number: string | null;
  invoice_due_date: string | null;
  invoice_status: InvoiceStatus | null;
  invoice_is_sample: boolean;
  outstanding_amount: string;
  currency: string;
  customer_id: number;
  customer_name: string;
  customer_email: string | null;
  rule_name: string;
  trigger_days_offset: number;
  payment_details_outdated?: boolean;
  tone: CollectionTone;
  scheduled_for: string;
  status: CollectionTaskStatus;
  suppression_reason: string | null;
  draft_subject: string | null;
  draft_body: string | null;
  ai_rationale: string | null;
  ai_provider: string | null;
  approved_at: string | null;
  sent_at: string | null;
  created_at: string | null;
}

export interface SchedulerRunSummary {
  broken_promises: number;
  suppressed_tasks: number;
  tasks_created: number;
  invoices_blocked: number;
}

export interface PaymentPromiseItem {
  id: number;
  invoice_id: number;
  invoice_number: string | null;
  customer_id: number;
  customer_name: string;
  promised_amount: string;
  currency: string;
  promised_date: string;
  status: PaymentPromiseStatus;
  notes: string | null;
  recorded_by: string;
  resolved_at: string | null;
  created_at: string | null;
}

export interface DisputeItem {
  id: number;
  invoice_id: number;
  invoice_number: string | null;
  outstanding_amount: string;
  currency: string;
  customer_id: number;
  customer_name: string;
  reason_code: DisputeReason;
  summary: string;
  status: DisputeStatus;
  opened_by: string;
  resolved_by: string | null;
  resolution_notes: string | null;
  resolved_at: string | null;
  created_at: string | null;
}

export interface AiUsageStats {
  used: number;
  limit: number;
  remaining: number;
  period_start: string;
  ai_driver: string;
  mail_driver: string;
}

export interface BatchDraftSummary {
  generated: number;
  failed: number;
  last_error: string | null;
}

export type EmailDirection = 'outbound' | 'inbound';

export type EmailDeliveryStatus =
  | 'queued'
  | 'sent'
  | 'delivered'
  | 'bounced'
  | 'complained'
  | 'failed'
  | 'received';

export type ReplyClassification =
  | 'promise_to_pay'
  | 'dispute'
  | 'already_paid'
  | 'request_invoice_copy'
  | 'out_of_office'
  | 'other';

export interface EmailExtractedData {
  suggested_action?: string | null;
  promised_date?: string | null;
  promised_amount?: string | null;
  dispute_reason?: DisputeReason | null;
}

export interface EmailMessageItem {
  id: number;
  invoice_id: number;
  collection_task_id: number | null;
  direction: EmailDirection;
  provider: string;
  provider_message_id: string | null;
  from_email: string;
  to_email: string;
  subject: string;
  body_text: string;
  status: EmailDeliveryStatus;
  sent_by: string;
  sent_at: string | null;
  delivered_at: string | null;
  bounced_at: string | null;
  ai_classification: ReplyClassification | null;
  ai_confidence: string | null;
  ai_summary: string | null;
  ai_extracted: EmailExtractedData | null;
  created_at: string | null;
}

export interface WorkspaceProfile {
  id: number;
  name: string;
  slug: string;
  logo_url: string | null;
  business_type: string | null;
  description: string | null;
  tax_id: string | null;
  country: string;
  default_currency: string;
  timezone: string;
  sender_name: string | null;
  reply_to_email: string | null;
  payment_instructions: string | null;
  payment_link: string | null;
}

export interface AuditLogEntry {
  id: number;
  action: string;
  actor_type: 'user' | 'system' | 'ai';
  actor_name: string;
  actor_email: string | null;
  entity_type: string;
  entity_id: number | null;
  before_data: Record<string, unknown> | null;
  after_data: Record<string, unknown> | null;
  ip_address: string | null;
  created_at: string;
}

export interface MonthlyReportPoint {
  month: string;
  label: string;
  invoiced_amount: string;
  collected_amount: string;
  net_gap: string;
  invoice_count: number;
  payment_count: number;
  collection_rate_percent: number;
}

export interface MonthlyReportResponse {
  currency: string;
  months: number;
  period_start: string;
  period_end: string;
  totals: {
    invoiced_amount: string;
    collected_amount: string;
    net_gap: string;
    current_outstanding: string;
    collection_rate_percent: number;
  };
  series: MonthlyReportPoint[];
}

export interface CustomerStatementEntry {
  date: string;
  type: string;
  reference: string;
  description: string;
  debit: string;
  credit: string;
  running_balance: string;
}

export interface CustomerStatementResponse {
  generated_at: string;
  period_from: string | null;
  period_to: string | null;
  organization: {
    name: string;
    logo_url: string | null;
    tax_id: string | null;
    reply_to_email: string | null;
    payment_instructions: string | null;
    payment_link: string | null;
  };
  customer: {
    id: number;
    company_name: string;
    contact_name: string | null;
    email: string | null;
    billing_address: string | null;
    currency: string;
    payment_terms_days: number;
  };
  summary: {
    currency: string;
    opening_balance: string;
    total_invoiced: string;
    total_paid: string;
    closing_balance: string;
  };
  entries: CustomerStatementEntry[];
}

export interface InvitationPreview {
  email: string;
  role: OrganizationRole;
  expires_at: string;
  user_exists: boolean;
  organization: {
    id: number;
    name: string;
    slug: string;
  };
}

export interface RolePermissionItem {
  code: Permission;
  label: string;
  group: string;
}

export interface RoleMatrixEntry {
  role: OrganizationRole;
  label: string;
  description: string;
  permissions: RolePermissionItem[];
}

export interface ImpersonationState {
  active: boolean;
  read_only: boolean;
  organization_id: number | null;
  expires_at: string | null;
}

export type SupportTicketCategory =
  | 'billing'
  | 'workspace'
  | 'membership'
  | 'technical'
  | 'custom_solution'
  | 'other';

export type SupportTicketPriority = 'low' | 'normal' | 'high' | 'urgent';

export type SupportTicketStatus =
  | 'open'
  | 'in_progress'
  | 'waiting_on_customer'
  | 'resolved'
  | 'closed';

export interface SupportTicketSummary {
  id: number;
  ticket_number: string;
  organization_id: number | null;
  organization_name: string | null;
  category: SupportTicketCategory;
  priority: SupportTicketPriority;
  status: SupportTicketStatus;
  subject: string;
  messages_count: number;
  created_at: string;
  updated_at: string;
  resolved_at: string | null;
}

export interface SupportTicketMessageItem {
  id: number;
  author_name: string;
  author_type: 'customer' | 'admin' | 'system';
  is_internal_note?: boolean;
  body: string;
  created_at: string;
}

export interface SupportTicketDetailResponse {
  ticket: {
    id: number;
    ticket_number: string;
    organization_id?: number | null;
    organization_name: string | null;
    user_id?: number | null;
    requester_name?: string;
    requester_email?: string;
    source?: string;
    category: SupportTicketCategory;
    priority: SupportTicketPriority;
    status: SupportTicketStatus;
    subject: string;
    page_url: string | null;
    created_at: string;
    resolved_at: string | null;
  };
  messages: SupportTicketMessageItem[];
}

export interface AdminOverviewResponse {
  metrics: {
    active_organizations: number;
    suspended_organizations: number;
    deleted_organizations: number;
    total_users: number;
    verified_users: number;
    suspended_users: number;
    open_tickets: number;
    in_progress_tickets: number;
    urgent_tickets: number;
    failed_jobs: number;
    monthly_ai_events: number;
    monthly_ai_cost_usd: number;
    total_live_invoices: number;
  };
  plan_breakdown: {
    code: string;
    name: string;
    count: number;
  }[];
  available_plans: {
    id: number;
    code: string;
    name: string;
    monthly_price_cents: number;
    is_public: boolean;
  }[];
  recent_admin_logs: {
    id: number;
    admin_name: string;
    admin_email: string | null;
    action: string;
    target_type: string;
    target_id: number | null;
    reason: string | null;
    metadata: Record<string, unknown> | null;
    created_at: string;
  }[];
}

export interface AdminUserItem {
  id: number;
  name: string;
  email: string;
  job_title: string | null;
  is_super_admin: boolean;
  email_verified_at: string | null;
  last_login_at: string | null;
  suspended_at: string | null;
  suspended_reason: string | null;
  created_at: string | null;
  memberships: {
    organization_id: number;
    organization_name: string;
    role: OrganizationRole;
    is_deleted: boolean;
    is_suspended: boolean;
  }[];
}

export interface AdminOrgSummary {
  id: number;
  name: string;
  slug: string;
  default_currency: string;
  reply_to_email: string | null;
  plan_code: string;
  plan_name: string;
  subscription_status: string;
  member_count: number;
  active_invoices_count: number;
  suspended_at: string | null;
  suspended_reason: string | null;
  deleted_at: string | null;
  created_at: string | null;
}

export interface AdminOrgDetailResponse {
  organization: {
    id: number;
    name: string;
    slug: string;
    timezone: string;
    default_currency: string;
    reply_to_email: string | null;
    suspended_at: string | null;
    suspended_reason: string | null;
    deleted_at: string | null;
    created_at: string | null;
  };
  subscription: {
    plan_code: string | null;
    plan_name: string | null;
    status: string;
    provider: string;
    external_subscription_id: string | null;
    current_period_end: string | null;
    cancel_at_period_end: boolean;
  } | null;
  effective_entitlements: Record<string, number | boolean | string>;
  overrides: {
    id: number;
    feature_key: string;
    value: number | boolean | string;
    reason: string | null;
    expires_at: string | null;
    is_active: boolean;
  }[];
  members: {
    user_id: number;
    name: string | null;
    email: string | null;
    role: OrganizationRole;
    email_verified: boolean;
    suspended: boolean;
    joined_at: string | null;
  }[];
  pending_invitations: {
    id: number;
    email: string;
    role: OrganizationRole;
    expires_at: string;
  }[];
  stats: {
    customers: number;
    active_invoices: number;
    total_invoices: number;
  };
  recent_audit: {
    id: number;
    action: string;
    entity_type: string;
    entity_id: number | null;
    created_at: string;
  }[];
  tickets: {
    id: number;
    ticket_number: string;
    subject: string;
    status: SupportTicketStatus;
    priority: SupportTicketPriority;
    updated_at: string;
  }[];
}

export interface AdminTicketSummary {
  id: number;
  ticket_number: string;
  organization_id: number | null;
  organization_name: string | null;
  user_id: number | null;
  requester_name: string;
  requester_email: string;
  source: string;
  category: SupportTicketCategory;
  priority: SupportTicketPriority;
  status: SupportTicketStatus;
  subject: string;
  messages_count: number;
  created_at: string;
  updated_at: string;
}

