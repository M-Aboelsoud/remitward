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
  last_login_at?: string | null;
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

export interface EntitlementsResponse {
  subscription: {
    plan_code: string | null;
    plan_name: string | null;
    status: string;
    billing_period: string;
    current_period_end: string | null;
  } | null;
  entitlements: Record<string, number | boolean | string>;
}

export interface TeamMember {
  user_id: number;
  name: string | null;
  email: string | null;
  role: OrganizationRole;
  joined_at: string | null;
  last_login_at: string | null;
}

export interface TeamInvitation {
  id: number;
  email: string;
  role: OrganizationRole;
  expires_at: string;
  invite_token?: string;
}

export interface TeamResponse {
  members: TeamMember[];
  invitations: TeamInvitation[];
}