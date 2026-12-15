export function formatMoney(amount: string | number, currency = 'USD'): string {
  const numeric = typeof amount === 'number' ? amount : Number(amount);
  const safe = Number.isFinite(numeric) ? numeric : 0;
  const formatted = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safe);

  return `${currency} ${formatted}`;
}

export function formatActionLabel(action: string): string {
  const map: Record<string, string> = {
    'organization.created': 'Workspace created',
    'organization.updated': 'Workspace settings updated',
    'onboarding.step_updated': 'Onboarding step saved',
    'team.invitation.created': 'Team invitation sent',
    'team.invitation.accepted': 'Team invitation accepted',
    'team.member.role_updated': 'Member role updated',
    'team.member.removed': 'Member removed',
    'customer.created': 'Customer added',
    'customer.updated': 'Customer updated',
    'customer.collections_paused': 'Customer collections paused',
    'customer.collections_resumed': 'Customer collections resumed',
    'customer.archived': 'Customer archived',
    'invoice.created': 'Invoice issued',
    'invoice.updated': 'Invoice updated',
    'payment.recorded': 'Payment recorded',
    'payment.reversed': 'Payment reversed',
    'import_batch.committed': 'CSV batch imported',
    'import_batch.reverted': 'CSV batch reverted',
    'onboarding.sample_data_loaded': 'Sample workspace loaded',
    'onboarding.sample_data_cleared': 'Sample workspace cleared',
    'collection_rule.created': 'Cadence rule created',
    'collection_rule.updated': 'Cadence rule updated',
    'collection_rule.deleted': 'Cadence rule deleted',
    'collection_task.skipped': 'Collection task skipped',
    'promise.created': 'Payment promise logged',
    'promise.kept': 'Payment promise kept',
    'promise.broken': 'Payment promise broken',
    'promise.cancelled': 'Payment promise cancelled',
    'dispute.opened': 'Invoice dispute opened',
    'dispute.resolved': 'Invoice dispute closed',
    'collection_task.draft_generated': 'AI collection draft generated',
    'collection_task.draft_edited': 'Collection draft edited',
    'collection_task.sent': 'Collection email approved & sent',
    'email.reply_classified': 'Customer reply classified by AI',
    'email.delivered': 'Collection email delivered',
    'email.bounced': 'Collection email bounced',
    'email.complained': 'Recipient marked spam complaint',
    'organization.settings_updated': 'Workspace profile & payment details updated',
    'organization.logo_updated': 'Company logo uploaded',
    'organization.logo_removed': 'Company logo removed',
    'team.invitation.revoked': 'Team invitation revoked',
    'team.invitation.resent': 'Team invitation resent',
    'billing.subscription.updated': 'Subscription plan updated',
    'billing.subscription.cancel_scheduled': 'Subscription cancellation scheduled',
    'organization.deleted': 'Workspace closed (30-day soft delete)',
    'team.member.left': 'Team member left workspace',
  };

  return map[action] ?? action.replaceAll('.', ' ');
}

export function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

export function formatOffsetLabel(days: number): string {
  if (days === 0) return 'On due date';
  if (days < 0) {
    const abs = Math.abs(days);
    return `${abs} day${abs === 1 ? '' : 's'} before due`;
  }
  return `+${days} day${days === 1 ? '' : 's'} overdue`;
}

export function formatSuppressionReason(code: string | null): string {
  if (!code) return '—';
  const map: Record<string, string> = {
    invoice_paid: 'Invoice settled in full',
    invoice_not_collectible: 'Invoice status not collectible',
    invoice_disputed: 'Blocked by open dispute',
    customer_paused: 'Customer collections paused',
    customer_unavailable: 'Customer archived or missing',
    invoice_paused: 'Invoice temporarily paused',
    active_promise: 'Covered by active payment promise',
    missing_customer_email: 'Missing customer billing email',
    sample_data_blocked: 'Sample sandbox (live email blocked)',
    skipped_by_user: 'Skipped manually by team',
  };
  return map[code] ?? code.replaceAll('_', ' ');
}

export function formatDisputeReason(code: string): string {
  const map: Record<string, string> = {
    pricing_mismatch: 'Pricing / Rate Mismatch',
    missing_po: 'Missing PO / Approval',
    service_quality: 'Deliverable / Scope Question',
    already_paid: 'Client Claims Already Paid',
    other: 'Other Billing Issue',
  };
  return map[code] ?? code.replaceAll('_', ' ');
}

export function formatReplyClassification(code: string | null): string {
  if (!code) return 'Unclassified';
  const map: Record<string, string> = {
    promise_to_pay: 'Promise to Pay',
    dispute: 'Billing Dispute',
    already_paid: 'Claims Already Paid',
    request_invoice_copy: 'Invoice Copy Requested',
    out_of_office: 'Out of Office',
    other: 'General Reply',
  };
  return map[code] ?? code.replaceAll('_', ' ');
}