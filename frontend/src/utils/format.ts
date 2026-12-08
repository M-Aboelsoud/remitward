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
  };

  return map[action] ?? action.replaceAll('.', ' ');
}

export function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}