import { useState, type ChangeEvent, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  ImagePlus,
  Landmark,
  Trash2,
} from 'lucide-react';
import { apiClient } from '../../api/client';
import { getApiErrorMessage } from '../../api/errors';
import type { WorkspaceProfile } from '../../types/api';
import { useAuth, useCan } from '../auth/authContext';
import { WorkspaceDangerZone } from './WorkspaceDangerZone';

const BUSINESS_TYPES = [
  'Digital Agency',
  'IT Consultancy',
  'Software Development',
  'Accounting / Advisory',
  'B2B Services',
  'Commercial / Distribution',
];

interface SettingsFormProps {
  workspace: WorkspaceProfile;
  canWrite: boolean;
  onSaved: (updated: WorkspaceProfile) => void;
}

function WorkspaceSettingsForm({ workspace, canWrite, onSaved }: SettingsFormProps) {
  const [name, setName] = useState(workspace.name);
  const [businessType, setBusinessType] = useState(workspace.business_type ?? 'Digital Agency');
  const [taxId, setTaxId] = useState(workspace.tax_id ?? '');
  const [description, setDescription] = useState(workspace.description ?? '');
  const [country, setCountry] = useState(workspace.country);
  const [defaultCurrency, setDefaultCurrency] = useState(workspace.default_currency);
  const [timezone, setTimezone] = useState(workspace.timezone);
  const [senderName, setSenderName] = useState(workspace.sender_name ?? '');
  const [replyToEmail, setReplyToEmail] = useState(workspace.reply_to_email ?? '');
  const [paymentInstructions, setPaymentInstructions] = useState(workspace.payment_instructions ?? '');
  const [paymentLink, setPaymentLink] = useState(workspace.payment_link ?? '');

  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const updateMutation = useMutation({
    mutationFn: async () => {
      const res = await apiClient.patch<{ workspace: WorkspaceProfile }>('/settings/workspace', {
        name: name.trim(),
        business_type: businessType || null,
        tax_id: taxId.trim() || null,
        description: description.trim() || null,
        country: country.trim().toUpperCase(),
        default_currency: defaultCurrency.trim().toUpperCase(),
        timezone: timezone.trim(),
        sender_name: senderName.trim() || null,
        reply_to_email: replyToEmail.trim() || null,
        payment_instructions: paymentInstructions.trim() || null,
        payment_link: paymentLink.trim() || null,
      });
      return res.data.workspace;
    },
    onSuccess: (updated) => {
      setError(null);
      setNotice('Workspace profile and settlement details saved.');
      onSaved(updated);
    },
    onError: (err) => setError(getApiErrorMessage(err)),
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    updateMutation.mutate();
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {notice ? (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
          <span className="flex items-center gap-1.5 font-medium">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            {notice}
          </span>
          <button type="button" onClick={() => setNotice(null)} className="font-semibold hover:underline">
            Dismiss
          </button>
        </div>
      ) : null}

      {error ? (
        <div className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}

      {/* Corporate Identity */}
      <section className="space-y-4 rounded-xl border border-line bg-surface p-5 shadow-xs">
        <div className="flex items-center gap-2">
          <Building2 className="h-4 w-4 text-brand-600" />
          <h2 className="text-sm font-semibold text-ink">Organization Identity &amp; Defaults</h2>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-ink-muted">
              Legal / Operating Name *
            </label>
            <input
              type="text"
              required
              disabled={!canWrite}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1 block w-full rounded-md border border-line px-3 py-2 text-sm text-ink focus:border-brand-600 focus:outline-none disabled:bg-canvas"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-ink-muted">
              Business Segment
            </label>
            <select
              disabled={!canWrite}
              value={businessType}
              onChange={(e) => setBusinessType(e.target.value)}
              className="mt-1 block w-full rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-brand-600 focus:outline-none disabled:bg-canvas"
            >
              {BUSINESS_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-ink-muted">
              Tax / CR Registration ID
            </label>
            <input
              type="text"
              disabled={!canWrite}
              value={taxId}
              onChange={(e) => setTaxId(e.target.value)}
              placeholder="e.g., CR-104922"
              className="font-financial mt-1 block w-full rounded-md border border-line px-3 py-2 text-sm text-ink focus:border-brand-600 focus:outline-none disabled:bg-canvas"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-ink-muted">
              Country (ISO-2) *
            </label>
            <input
              type="text"
              maxLength={2}
              required
              disabled={!canWrite}
              value={country}
              onChange={(e) => setCountry(e.target.value.toUpperCase())}
              className="mt-1 block w-full rounded-md border border-line px-3 py-2 font-mono text-sm uppercase text-ink focus:border-brand-600 focus:outline-none disabled:bg-canvas"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-ink-muted">
              Base Currency *
            </label>
            <input
              type="text"
              maxLength={3}
              required
              disabled={!canWrite}
              value={defaultCurrency}
              onChange={(e) => setDefaultCurrency(e.target.value.toUpperCase())}
              className="mt-1 block w-full rounded-md border border-line px-3 py-2 font-mono text-sm uppercase text-ink focus:border-brand-600 focus:outline-none disabled:bg-canvas"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-ink-muted">
              Timezone *
            </label>
            <input
              type="text"
              required
              disabled={!canWrite}
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              className="mt-1 block w-full rounded-md border border-line px-3 py-2 text-sm text-ink focus:border-brand-600 focus:outline-none disabled:bg-canvas"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wide text-ink-muted">
            Company Summary (Appears on Statements)
          </label>
          <textarea
            rows={2}
            disabled={!canWrite}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Brief description of your company or billing division"
            className="mt-1 block w-full rounded-md border border-line px-3 py-2 text-sm text-ink focus:border-brand-600 focus:outline-none disabled:bg-canvas"
          />
        </div>
      </section>

      {/* Settlement & Outbound Billing Details */}
      <section className="space-y-4 rounded-xl border border-line bg-surface p-5 shadow-xs">
        <div className="flex items-center gap-2">
          <Landmark className="h-4 w-4 text-brand-600" />
          <div>
            <h2 className="text-sm font-semibold text-ink">Settlement &amp; Outbound Email Details</h2>
            <p className="text-xs text-ink-muted">
              Automatically included on Customer Statements and injected into Gemini AI collection drafts so clients know exactly how to pay.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-ink-muted">
              Outbound Sender Name
            </label>
            <input
              type="text"
              disabled={!canWrite}
              value={senderName}
              onChange={(e) => setSenderName(e.target.value)}
              placeholder="e.g., Acme Billing Team"
              className="mt-1 block w-full rounded-md border border-line px-3 py-2 text-sm text-ink focus:border-brand-600 focus:outline-none disabled:bg-canvas"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-ink-muted">
              Reply-To Billing Email
            </label>
            <input
              type="email"
              disabled={!canWrite}
              value={replyToEmail}
              onChange={(e) => setReplyToEmail(e.target.value)}
              placeholder="billing@yourcompany.com"
              className="mt-1 block w-full rounded-md border border-line px-3 py-2 text-sm text-ink focus:border-brand-600 focus:outline-none disabled:bg-canvas"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wide text-ink-muted">
            Bank Transfer / IBAN / SWIFT Instructions
          </label>
          <textarea
            rows={3}
            disabled={!canWrite}
            value={paymentInstructions}
            onChange={(e) => setPaymentInstructions(e.target.value)}
            placeholder="Bank: Qatar National Bank (QNB) · Account Name: Soltech WLL · IBAN: QA00QNBA000000000000000000 · SWIFT: QNBAQAQA"
            className="mt-1 block w-full rounded-md border border-line px-3 py-2 text-sm text-ink focus:border-brand-600 focus:outline-none disabled:bg-canvas"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wide text-ink-muted">
            Online Payment Portal Link (Optional)
          </label>
          <input
            type="url"
            disabled={!canWrite}
            value={paymentLink}
            onChange={(e) => setPaymentLink(e.target.value)}
            placeholder="https://pay.yourcompany.com"
            className="mt-1 block w-full rounded-md border border-line px-3 py-2 text-sm text-ink focus:border-brand-600 focus:outline-none disabled:bg-canvas"
          />
        </div>

        {canWrite ? (
          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={updateMutation.isPending}
              className="inline-flex min-h-10 items-center rounded-md bg-brand-600 px-5 py-2 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-60"
            >
              {updateMutation.isPending ? 'Saving settings…' : 'Save Workspace Settings'}
            </button>
          </div>
        ) : null}
      </section>
    </form>
  );
}

export function WorkspaceSettingsPage() {
  const { activeOrganization, refreshSession } = useAuth();
  const canWrite = useCan('org.settings.write');
  const queryClient = useQueryClient();
  const [logoError, setLogoError] = useState<string | null>(null);

  const { data: workspace, isLoading } = useQuery({
    queryKey: ['workspace-settings', activeOrganization?.id],
    queryFn: async () => {
      const res = await apiClient.get<{ workspace: WorkspaceProfile }>('/settings/workspace');
      return res.data.workspace;
    },
    enabled: Boolean(activeOrganization),
  });

  const syncCaches = async (updated: WorkspaceProfile) => {
    queryClient.setQueryData(['workspace-settings', activeOrganization?.id], updated);
    await queryClient.invalidateQueries({ queryKey: ['organization'] });
    await queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
    await refreshSession();
  };

  const uploadLogoMutation = useMutation({
    mutationFn: async (file: File) => {
      const formData = new FormData();
      formData.append('logo', file);
      const res = await apiClient.post<{ workspace: WorkspaceProfile }>(
        '/settings/workspace/logo',
        formData,
        { headers: { 'Content-Type': 'multipart/form-data' } }
      );
      return res.data.workspace;
    },
    onSuccess: async (updated) => {
      setLogoError(null);
      await syncCaches(updated);
    },
    onError: (err) => setLogoError(getApiErrorMessage(err)),
  });

  const deleteLogoMutation = useMutation({
    mutationFn: async () => {
      const res = await apiClient.delete<{ workspace: WorkspaceProfile }>('/settings/workspace/logo');
      return res.data.workspace;
    },
    onSuccess: async (updated) => {
      setLogoError(null);
      await syncCaches(updated);
    },
    onError: (err) => setLogoError(getApiErrorMessage(err)),
  });

  const handleLogoChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      uploadLogoMutation.mutate(file);
    }
    e.target.value = '';
  };

  if (isLoading || !workspace) {
    return (
      <div className="rounded-xl border border-line bg-surface p-6 text-sm text-ink-muted">
        Loading workspace settings…
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-ink sm:text-2xl">
          Workspace Settings &amp; Branding
        </h1>
        <p className="mt-0.5 text-sm text-ink-muted">
          Manage your company logo, tax registration, and bank/IBAN settlement instructions.
        </p>
      </div>

      {/* Company Logo Card */}
      <section className="flex flex-col gap-4 rounded-xl border border-line bg-surface p-5 shadow-xs sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-4">
          {workspace.logo_url ? (
            <img
              src={workspace.logo_url}
              alt={`${workspace.name} logo`}
              className="h-16 w-16 rounded-lg border border-line object-contain bg-white p-1"
            />
          ) : (
            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-lg border border-dashed border-line bg-canvas text-lg font-bold text-ink-muted">
              {workspace.name.slice(0, 2).toUpperCase()}
            </div>
          )}

          <div>
            <h2 className="text-sm font-semibold text-ink">Company Logo</h2>
            <p className="text-xs text-ink-muted">
              PNG, JPG, or WebP up to 2 MB. Rendered on Customer Statements of Account.
            </p>
            {logoError ? <p className="mt-1 text-xs font-medium text-red-700">{logoError}</p> : null}
          </div>
        </div>

        {canWrite ? (
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-md border border-line bg-surface px-3.5 py-2 text-xs font-semibold text-ink hover:bg-slate-50">
              <ImagePlus className="h-3.5 w-3.5 text-brand-600" />
              {uploadLogoMutation.isPending ? 'Uploading…' : 'Upload Logo'}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                disabled={uploadLogoMutation.isPending}
                onChange={handleLogoChange}
                className="sr-only"
              />
            </label>
            {workspace.logo_url ? (
              <button
                type="button"
                disabled={deleteLogoMutation.isPending}
                onClick={() => deleteLogoMutation.mutate()}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-100"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Remove
              </button>
            ) : null}
          </div>
        ) : null}
      </section>

      <WorkspaceSettingsForm
        key={`${workspace.id}-${workspace.name}-${workspace.tax_id ?? ''}-${workspace.payment_instructions ?? ''}`}
        workspace={workspace}
        canWrite={canWrite}
        onSaved={(updated) => {
          void syncCaches(updated);
        }}
      />
      <WorkspaceDangerZone/>
    </div>
  );
}