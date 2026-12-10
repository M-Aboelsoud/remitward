import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { FlaskConical, Trash2, Upload } from 'lucide-react';
import { apiClient } from '../../api/client';
import { getApiErrorMessage } from '../../api/errors';
import type { OrganizationDetail } from '../../types/api';
import { useAuth, useCan } from '../../features/auth/authContext';

interface OrganizationShowResponse {
  organization: OrganizationDetail;
  role: string;
}

export function SampleDataBanner() {
  const { activeOrganization } = useAuth();
  const canConfigureOrg = useCan('org.settings.write');
  const canImport = useCan('invoices.import');
  const queryClient = useQueryClient();

  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { data } = useQuery({
    queryKey: ['organization', activeOrganization?.id],
    queryFn: async () => {
      const res = await apiClient.get<OrganizationShowResponse>('/organization');
      return res.data;
    },
    enabled: Boolean(activeOrganization),
  });

  const clearMutation = useMutation({
    mutationFn: async () => {
      await apiClient.delete('/onboarding/sample-data');
    },
    onSuccess: () => {
      setError(null);
      setConfirming(false);
      queryClient.invalidateQueries({ queryKey: ['organization'] });
      queryClient.invalidateQueries({ queryKey: ['onboarding-state'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
      queryClient.invalidateQueries({ queryKey: ['customers'] });
      queryClient.invalidateQueries({ queryKey: ['invoices'] });
      queryClient.invalidateQueries({ queryKey: ['collection-tasks'] });
      queryClient.invalidateQueries({ queryKey: ['promises'] });
      queryClient.invalidateQueries({ queryKey: ['disputes'] });
    },
    onError: (err) => setError(getApiErrorMessage(err)),
  });

  if (!data?.organization.has_sample_data) {
    return null;
  }

  return (
    <div className="border-b border-amber-200 bg-amber-50/90 px-4 py-2.5 sm:px-6 lg:px-8 print:hidden">
      <div className="mx-auto flex max-w-7xl flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-2.5 text-xs text-amber-950 sm:items-center">
          <FlaskConical className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 sm:mt-0" />
          <div>
            <span className="font-semibold">Sample Workspace Active</span>
            <span className="text-amber-900">
              {' '}— Demo clients and invoices are isolated from plan limits and hard-blocked from outbound emails.
            </span>
            {error ? <p className="mt-0.5 font-medium text-red-700">{error}</p> : null}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canImport ? (
            <Link
              to="/imports"
              className="inline-flex min-h-8 items-center gap-1.5 rounded-md border border-amber-300 bg-white px-2.5 py-1 text-xs font-semibold text-amber-950 hover:bg-amber-100/60"
            >
              <Upload className="h-3.5 w-3.5" />
              Import Real CSV
            </Link>
          ) : null}

          {canConfigureOrg ? (
            confirming ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={clearMutation.isPending}
                  onClick={() => clearMutation.mutate()}
                  className="inline-flex min-h-8 items-center rounded-md bg-red-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-60"
                >
                  {clearMutation.isPending ? 'Clearing…' : 'Confirm Clear'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirming(false)}
                  className="inline-flex min-h-8 items-center rounded-md border border-amber-300 bg-white px-2.5 py-1 text-xs font-semibold text-amber-900"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirming(true)}
                className="inline-flex min-h-8 items-center gap-1.5 rounded-md border border-amber-300 bg-amber-100/70 px-2.5 py-1 text-xs font-semibold text-amber-950 hover:bg-amber-200/70"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clear Sample Data
              </button>
            )
          ) : null}
        </div>
      </div>
    </div>
  );
}