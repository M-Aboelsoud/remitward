1. System Topology & Repository Architecture

- RemitWard uses a Modular Monolith backend (Laravel + MySQL 8 + Redis) paired with a decoupled React + Tailwind CSS SPA inside a single GitHub monorepo (remitward). This gives us one atomic pull request per feature, unified CI checks, and zero microservice overhead while maintaining strict domain boundaries.

  1.1 Monorepo Structure
  remitward/
  ├── .github/
  │ └── workflows/
  │ ├── backend-ci.yml # Laravel Pint, PHPStan (Level 6+), Pest test suite
  │ └── frontend-ci.yml # ESLint, TypeScript/JS check, Vite production build
  ├── backend/ # Laravel REST API (PHP 8.4, Sanctum, Horizon/Queues)
  │ ├── app/
  │ │ ├── Domains/ # Strict domain modules (business logic lives here)
  │ │ │ ├── Identity/ # Auth, sessions, invitations, password recovery
  │ │ │ ├── Organizations/ # Tenant lifecycle, settings, RBAC policies
  │ │ │ ├── Billing/ # Plans, subscriptions, entitlement overrides
  │ │ │ ├── Onboarding/ # Wizard progress, sample dataset seeder/wiper
  │ │ │ ├── Customers/ # Client profiles, suppression flags, history
  │ │ │ ├── Invoices/ # Invoices, append-only payment ledger, aging, CSV batches
  │ │ │ ├── Collections/ # Cadence rules, suppression guard, task scheduler
  │ │ │ ├── Communications/ # MailTransportInterface, webhooks, reply threading
  │ │ │ ├── AI/ # Versioned LLM prompts, strict JSON validators, cost ledger
  │ │ │ └── Audit/ # Immutable activity & compliance logs
  │ │ ├── Http/ # Thin Controllers, FormRequests, API Resources, Middleware
  │ │ └── Support/ # Shared Value Objects (Money), Enums, TenantContext
  │ ├── database/
  │ └── tests/
  │ ├── Feature/ # API, RBAC, Tenant Isolation, Financial Math tests
  │ └── Unit/ # State machines, suppression logic, AI schema validators
  ├── frontend/ # React + Vite + Tailwind CSS SPA
  │ ├── src/
  │ │ ├── api/ # Typed Axios client, auth & tenant header interceptors
  │ │ ├── components/ # Reusable UI primitives (theme tokens plugged in later)
  │ │ ├── features/ # Domain-mirrored modules (onboarding, invoices, queue, team)
  │ │ ├── hooks/ # Auth, RBAC capability checks, entitlement hooks
  │ │ └── layouts/ # Responsive AppShell & AuthLayout
  └── docs/
  ├── architecture/ # This blueprint + ADRs (Architecture Decision Records)
  └── api/ # OpenAPI 3.1 specification (L5-Swagger / Scramble)

  1.2 Git & Release Discipline

- Branch Protection (main): Direct pushes blocked. Every change lands via a feature branch (feat/<module>-<slug>, fix/<slug>, chore/<slug>) passing all CI checks.

- Conventional Commits: feat(rbac): enforce invoice write policy, fix(ledger): prevent overpayment drift, test(tenancy): assert cross-org invoice 404.

- No Silent Failures: All financial calculations run inside DB::transaction() with row-level locking (lockForUpdate()). All external calls (LLM, Email API) run asynchronously on dedicated Redis queues (ai, mail, imports) with explicit retry policies and dead-letter logging.

2. Multi-Tenancy, 4-Tier RBAC & Entitlements
   2.1 Hard Tenant Isolation

- Context Resolution: Authenticated API requests resolve the active tenant via X-Organization-Id header (validated against organization_user membership) into a request-scoped TenantContext singleton.

- Query Enforcement: Every tenant-owned Eloquent model uses a shared BelongsToOrganization trait that automatically sets organization_id on creation and applies a mandatory OrganizationScope global query scope.

- Zero Enumeration: Cross-tenant ID lookups return 404 Not Found (never 403), preventing attackers from confirming whether an ID exists in another company's account.

  2.2 Foundation 4-Tier RBAC Permission Matrix

- Authorization is capability-based, never role-string-based. Controllers and Policies check Permission enums (e.g., $user->hasPermission($org, Permission::COLLECTIONS_APPROVE)), while Roles serve as clean default bundles.

Capability Enum Owner Admin Finance Read-Only
org.delete / billing.manage Yes — — —
org.settings.write / team.manage Yes Yes — —
integrations.manage / collections.rules.write Yes Yes — —
customers.write / invoices.write / invoices.import Yes Yes Yes —
payments.record / payments.reverse Yes Yes Yes —
collections.approve / collections.send / disputes.manage Yes Yes Yes —
dashboard.view / invoices.view / audit.view Yes Yes Yes Yes

2.3 Entitlements & Custom-Client Override Engine
To support self-serve tier upgrades and bespoke enterprise deals without branching code:

- Standard Plans (plans): Seeded with starter, growth, pro, managed, and custom (is_public = false for custom). Each plan defines a JSON entitlement baseline (max_active_invoices, max_team_seats, monthly_ai_credits, custom_sending_domain, api_access, priority_workflows).
- Per-Organization Overrides (organization_entitlement_overrides): Stores explicit key/value overrides per organization (e.g., max_active_invoices = 5000, custom_erp_connector = true, expires_at = null) with an audit note.
- Resolution Rule: EntitlementService::get($org, $key) checks organization_entitlement_overrides first, then falls back to the organization's active plan baseline. Adding a custom feature for a single paying client becomes a database configuration toggle + modular service binding.

3. Complete MySQL 8 Database Schema
   Global Database Invariants:

- Engine: InnoDB, Charset: utf8mb4, Collation: utf8mb4_unicode_ci, Strict Mode enabled (STRICT_TRANS_TABLES).
- Money: DECIMAL(19,4) paired with explicit ISO-4217 CHAR(3) currency codes. Zero floating-point math anywhere.
- Time: All TIMESTAMP columns stored strictly in UTC; organizations.timezone stores the IANA identifier (e.g., Asia/Qatar) for scheduling and UI display.
- Indexing: Every tenant-owned table carries a composite index starting with organization_id.

  3.1 Identity, Tenancy, Billing & Onboarding
  Table / Key Columns & Constraints / Purpose
  - users / id, name, email (UNIQUE), password, email_verified_at, last_login_at, timestamps / Global user accounts
  - organizations / id, name, slug (UNIQUE), business_type, country CHAR(2), timezone, default_currency CHAR(3), onboarding_step, onboarding_completed_at, has_sample_data BOOL, sender_name, reply_to_email, timestamps / Tenant root + self-serve onboarding state
  - organization_user / id, organization_id (FK), user_id (FK), role ENUM('owner','admin','finance','read_only'), joined_at, UNIQUE(organization_id, user_id) / Multi-org membership + 4-tier RBAC
  - organization_invitations / id, organization_id (FK), email, role, token_hash (UNIQUE), invited_by_user_id (FK), expires_at, accepted_at, timestamps / Secure team onboarding links
  - plans / id, code (UNIQUE), name, monthly_price_cents INT, currency CHAR(3), is_public BOOL, entitlements_json JSON, timestamps / Standard & custom tier definitions
  - subscriptions / id, organization_id (FK), plan_id (FK), status ENUM('trialing','active','past_due','cancelled','custom_manual'), billing_period, provider, external_subscription_id, current_period_end, timestamps / Active billing state (manual pilot or MoR)
  - organization_entitlement_overrides / id, organization_id (FK), feature_key, value_json JSON, reason, expires_at, created_by_user_id, UNIQUE(organization_id, feature_key) / Case-by-case custom client upgrades

    3.2 Financial Core & CSV Ingestion
    Table / Key Columns & Constraints / Purpose
    - customers / id, organization_id (FK), company_name, contact_name, email, phone, billing_address TEXT, currency CHAR(3), payment_terms_days SMALLINT, collections_paused BOOL, pause_reason, is_sample BOOL, notes TEXT, timestamps, soft-deletes. INDEX(organization_id, email) / B2B debtor directory with sample-data isolation & pause switch
    - import_batches / id, organization_id (FK), uploaded_by_user_id (FK), filename, storage_path, column_mapping_json JSON, total_rows, imported_rows, skipped_rows, failed_rows, error_report_json JSON, status ENUM('pending','previewed','processing','completed','failed','reverted'), timestamps / Safe, auditable, reversible CSV ingestion
    - invoices / id, organization_id (FK), customer_id (FK), import_batch_id (FK NULL), invoice_number, external_reference, issue_date DATE, due_date DATE, currency CHAR(3), total_amount DECIMAL(19,4), paid_amount DECIMAL(19,4) DEFAULT 0, outstanding_amount DECIMAL(19,4), status ENUM('draft','open','partially_paid','paid','overdue','disputed','cancelled','written_off'), collections_paused_until TIMESTAMP NULL, is_sample BOOL, description TEXT, source ENUM('manual','csv','sample','api'), timestamps. UNIQUE(organization_id, invoice_number), INDEX(organization_id, status, due_date) / Authoritative invoice record; outstanding_amount updated strictly inside payment transactions
    - invoice_attachments / id, organization_id (FK), invoice_id (FK), disk, path, original_name, mime_type, size_bytes, uploaded_by_user_id, timestamps / Supporting PDFs, POs, or contracts
    - payments / id, organization_id (FK), customer_id (FK), invoice_id (FK), entry_type ENUM('payment','reversal','adjustment') DEFAULT 'payment', reversed_payment_id (FK NULL), amount DECIMAL(19,4) (signed for reversals), currency CHAR(3), payment_date DATE, reference, source ENUM('manual','csv','bank_match'), recorded_by_user_id (FK), notes TEXT, created_at (immutable—no updated_at)
      / Append-only payment ledger; mistakes are reversed, never silently overwritten

      3.3 Collections Engine, Communications, AI & Audit
      Table / Key Columns & Constraints / Purpose
      - collection_rules / id, organization_id (FK), name, trigger_type ENUM('before_due','on_due','after_due','after_broken_promise'), days_offset SMALLINT, tone ENUM('friendly','professional','firm','escalation'), requires_approval BOOL DEFAULT TRUE, is_active BOOL DEFAULT TRUE, sort_order SMALLINT, template_hint TEXT, timestamps / Configurable cadence rules with sensible defaults
      - collection_tasks / id, organization_id (FK), customer_id (FK), invoice_id (FK), collection_rule_id (FK NULL), task_type ENUM('ai_email_draft','manual_review','broken_promise_followup','dispute_review'), status ENUM('pending_ai','awaiting_approval','approved','sent','skipped','suppressed','failed'), scheduled_for TIMESTAMP, draft_subject, draft_body TEXT, approved_by_user_id (FK NULL), approved_at, suppression_reason, timestamps. INDEX(organization_id, status, scheduled_for) / Core operational queue powering the Approval Inbox
      - communications / id, organization_id (FK), customer_id (FK), invoice_id (FK NULL), collection_task_id (FK NULL), channel ENUM('email','manual_note'), direction ENUM('outbound','inbound'), from_address, to_address, subject, body_text TEXT, body_html TEXT, message_id_header, in_reply_to_header, provider_message_id, delivery_status ENUM('queued','sent','delivered','bounced','complained','failed','received'), sent_at, received_at, timestamps. INDEX(organization_id, invoice_id, created_at) / Threaded email & communication ledger
      - payment_promises / id, organization_id (FK), customer_id (FK), invoice_id (FK), source_communication_id (FK NULL), promised_amount DECIMAL(19,4), promised_date DATE, status ENUM('active','fulfilled','broken','superseded'), customer_explanation TEXT, created_by_user_id (FK NULL), timestamps / Structured promise tracking & auto-suppression
      - disputes / id, organization_id (FK), customer_id (FK), invoice_id (FK), source_communication_id (FK NULL), category ENUM('missing_po','missing_docs','pricing_error','service_issue','already_paid','other'), description TEXT, status ENUM('open','investigating','resolved','rejected'), resolution_notes TEXT, resolved_at, resolved_by_user_id (FK NULL), timestamps
        / Dispute isolation & resolution workflow
      - ai_events / id, organization_id (FK), related_type, related_id, task_type ENUM('email_draft','reply_classify','thread_summary'), prompt_version, model, input_snapshot_json JSON, structured_output_json JSON, status ENUM('succeeded','validation_failed','provider_error'), input_tokens INT, output_tokens INT, estimated_cost_usd DECIMAL(10,6), latency_ms INT, created_at /Full AI auditability & per-tenant unit economics
      - audit_logs / id, organization_id (FK), actor_type ENUM('user','system','ai'), user_id (FK NULL), action, entity_type, entity_id, before_data JSON NULL, after_data JSON NULL, ip_address VARCHAR(45), user_agent, created_at (immutable) / Tamper-evident compliance & trust log

4.  Deterministic State Machines & Suppression Guardrails
    4.1 Invoice Lifecycle State Machine

    No controller may directly assign $invoice->status = .... All status transitions flow exclusively through InvoiceStateService:
    - draft → open | cancelled
    - open → partially_paid | paid | overdue | disputed | cancelled
    - overdue → partially_paid | paid | disputed | written_off | cancelled
    - partially_paid → paid | overdue (when due_date < today and balance > 0) | disputed | written_off
    - disputed → open | overdue | partially_paid | paid | cancelled | written_off (upon dispute resolution, status is recalculated - - deterministically from outstanding_amount and due_date)
    - paid, cancelled, written_off → Terminal states (except a paid invoice returning to open/overdue/partially_paid if a payment is explicitly reversed via a reversal ledger entry).

      4.2 Hard Suppression Guardrails (SuppressionGuard)
      Evaluated twice—once when scheduling a collection_task and again immediately inside the Mail Worker milliseconds before calling the email API:
      A message is immediately suppressed (status → suppressed with logged reason) if ANY of the following holds:
      1. Invoice status is paid, cancelled, written_off, draft, or disputed.
      2. invoice.outstanding_amount <= 0.
      3. invoice.is_sample === true (sample invoices simulate sending locally in the UI and never leave the server via real SMTP/API).
      4. customer.collections_paused === true or invoice.collections_paused_until > now().
      5. An active payment_promise exists on that invoice with promised_date >= today (in the organization's timezone).
      6. Another outbound collection email was already sent for the same invoice within the organization's cooldown window (default: 48 hours), preventing accidental double-sends.

      4.3 Self-Serve Onboarding Wizard State Machine
      Tracked on organizations.onboarding_step so users can resume seamlessly on any device:
      1. company_profile (Required): Company name, default currency, timezone, reply-to email.
      2. data_ingest (Choice): Upload CSV with interactive column mapper OR 1-click "Load Sample Workspace" (seeds 6 realistic agency clients, 12 invoices across aging buckets, 2 promises, 1 dispute, and 3 pre-built AI drafts).
      3. collection_policy (Optional / Skippable): Pre-loaded with industry-standard 5-step cadence (-7d, 0d, +3d, +7d, +14d) and Professional tone; user can customize or click Keep Smart Defaults.
      4. first_approval (Interactive Tutorial): Drops the user directly onto a real (or sample) item in the Approval Queue with guided inline callouts for Approve & Send, Mark Already Paid, and Log Promise. Completing or dismissing sets onboarding_completed_at.
      - 1-Click Demo Reset: Whenever has_sample_data === true, a subtle top banner offers "Clear Sample Data & Import Real Invoices", cleanly purging all is_sample = true records in a single transaction.

5.  REST API Contract (v1) & AI Structured I/O
    All endpoints are prefixed /api/v1, require Authorization: Bearer <token> (Sanctum) except auth/webhooks, and enforce X-Organization-Id + Laravel Policies.

    5.1 Core Endpoint Map
    (Domain Method & Path Required Permission Responsibility)
    - Auth POST /auth/register, /login, /logout, /forgot-password Public / Auth Account creation, Sanctum token/cookie sessions
    - Onboarding GET /onboarding/state, PATCH /onboarding/step, POST /onboarding/sample-data, DELETE /onboarding/sample-data org.settings.write Wizard progression & demo sandbox toggle
    - Org & Team GET/PATCH /organization, GET/POST /team/invitations, PATCH/DELETE /team/members/{id} team.manage Org config, 4-tier RBAC invites & role updates
    - Billing GET /billing/plans, GET /billing/entitlements, POST /billing/upgrade, POST /billing/custom-inquiry billing.manage (read: all) Self-serve plan view, live quota usage, custom quote request
    - Dashboard GET /dashboard/summary, GET /dashboard/aging, GET /dashboard/action-feed dashboard.view Overdue totals, 0-30/31-60/61-90/90+ buckets, urgent items
    - Customers GET/POST /customers, GET/PATCH /customers/{id}, POST /customers/{id}/toggle-pause customers.view / .write Client directory, timeline, collection pause switch
    - Invoices GET/POST /invoices, GET/PATCH /invoices/{id}, POST /invoices/{id}/payments, POST /payments/{id}/reverse invoices.write / payments.record CRUD, deterministic payment recording & reversals
    - CSV Import POST /imports/upload, POST /imports/{id}/preview, POST /imports/{id}/commit, POST /imports/{id}/revert invoices.import Column mapping, dry-run validation, atomic commit/rollback
    - Rules GET/POST/PATCH/DELETE /collection-rules collections.rules.write Configure follow-up schedule & tones
    - Approval Queue GET /collection-tasks, POST /collection-tasks/{id}/approve, POST /collection-tasks/{id}/skip, POST /collection-tasks/{id}/regenerate collections.approve The Hero Inbox: edit/approve/send, skip, or mark paid in 1 click
    - Promises & Disputes GET/POST/PATCH /payment-promises, GET/POST/PATCH /disputes disputes.manage Manual or AI-assisted logging & resolution
    - Communications GET /invoices/{id}/communications, POST /communications/inbound-classify collections.approve Thread history + paste/ingest client reply for AI classification
    - Audit GET /audit-logs audit.view Filterable immutable trail of human, system, and AI actions
    - Webhooks POST /webhooks/mail/{provider} Signed Webhook HMAC Delivery, bounce, spam complaint, and inbound reply capture

           5.2 Strict AI JSON Contracts (AiService)
           Every LLM call enforces strict JSON Schema output validated by PHP before persisting to ai_events. Invalid schemas trigger one automatic repair retry, then gracefully fall back to deterministic templates without blocking operations.

           - Contract A — email_draft Output Schema:
           {
            "subject": "string (max 120 chars, includes invoice number)",
            "body_text": "string (concise, natural B2B email; never fabricates discounts or terms)",
            "tone_used": "friendly | professional | firm | escalation",
            "referenced_invoice_number": "string (must match input invoice_number exactly)",
            "referenced_amount_formatted": "string (must match deterministic outstanding balance)",
            "risk_flags": ["string (e.g., 'previous_broken_promise', 'high_value_client')"]
            }

            - Contract B — reply_classify Output Schema:
            {
            "intent": "payment_confirmation | promise_to_pay | already_paid | docs_requested | po_issue | dispute | delay_notice | general_question | other",
            "confidence": 0.94,
            "requires_human_attention": true,
            "extracted_promise": {
                "detected": true,
                "promised_date": "YYYY-MM-DD or null",
                "promised_amount": "decimal string or null",
                "explanation": "string or null"
            },
            "suggested_dispute_category": "missing_po | missing_docs | pricing_error | service_issue | already_paid | other | null",
            "conversation_summary": "string (2 sentences max)",
            "recommended_next_action": "record_promise | pause_and_verify_payment | open_dispute | attach_requested_docs | manual_reply | no_action"
            }

6.  Engineering Standards & Milestone 0 Sign-Off
    6.1 Non-Negotiable Quality Gates
    - Code Clarity: Strict types (declare(strict_types=1);) in every PHP file; PHPDoc blocks on all Domain Services explaining business invariants (not restating obvious syntax); zero logic inside Controllers or Blade/React view templates.

    - Mandatory Automated Test Coverage: Before any milestone closes, automated Pest tests must pass for:
    1. Tenant Isolation Matrix (Org A can never read, mutate, or enumerate Org B's records).
    2. 4-Tier RBAC Matrix (every endpoint tested against Owner, Admin, Finance, and Read-Only).
    3. Financial Math & Ledger Reversals (partial payments, multi-currency precision, zero floating-point drift, reversal recalculation).
    4. Suppression Guardrails (paid, disputed, paused, promised, and sample invoices are provably blocked from dispatch).
    - Security Baseline: Sanctum HttpOnly cookie or bearer auth with strict CORS, encrypted integration secrets (encrypted casts), rate-limited auth/AI/import endpoints, signed mail webhook verification, and automated nightly encrypted MySQL dumps.
