import { useState, type FormEvent } from 'react';
import { AlertCircle, CheckCircle2, Clock, Mail, MessageSquare, ShieldCheck } from 'lucide-react';
import { apiClient } from '../../api/client';
import { getApiErrorMessage } from '../../api/errors';
import { SeoHead } from '../../components/seo/SeoHead';

const CONTACT_TOPICS = [
  'Product & Onboarding',
  'Growth / Scale Plan Inquiry',
  'CSV Migration Assistance',
  'Security & Compliance',
  'Custom Solution / Enterprise Override',
  'Other',
];

export function ContactPage() {
  const [formLoadedAt] = useState<number>(() => Math.floor(Date.now() / 1000));
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [company, setCompany] = useState('');
  const [topic, setTopic] = useState(CONTACT_TOPICS[0]);
  const [message, setMessage] = useState('');
  const [website, setWebsite] = useState(''); // Hidden anti-spam honeypot

  const [submitting, setSubmitting] = useState(false);
  const [submittedMessage, setSubmittedMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const res = await apiClient.post<{ message: string }>('/contact', {
        name: name.trim(),
        email: email.trim(),
        company: company.trim() || null,
        topic,
        message: message.trim(),
        website,
        form_loaded_at: formLoadedAt,
      });
      setSubmittedMessage(res.data.message);
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="py-14 lg:py-20">
      <SeoHead
        title="Contact Sales & Support"
        description="Reach the RemitWard team for CSV onboarding, custom enterprise seat or invoice overrides, security reviews, and billing questions."
        canonicalPath="/contact"
      />
      <div className="mx-auto grid max-w-6xl grid-cols-1 gap-10 px-4 sm:px-6 lg:grid-cols-12 lg:px-8">
        {/* Left Column: Direct Channels */}
        <div className="space-y-6 lg:col-span-5">
          <div>
            <span className="text-xs font-semibold uppercase tracking-wider text-brand-700">
              Contact RemitWard
            </span>
            <h1 className="mt-2 text-3xl font-bold tracking-tight text-ink">
              Talk with our team
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-ink-muted">
              Questions about CSV migration, custom seat or invoice overrides, or security governance? Reach out directly and a product specialist will respond within one business day.
            </p>
          </div>

          <div className="space-y-4 rounded-xl border border-line bg-surface p-5 shadow-2xs">
            <div className="flex items-start gap-3">
              <Mail className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" />
              <div>
                <div className="text-xs font-semibold text-ink">Direct Billing &amp; Sales Desk</div>
                <a
                  href="mailto:hello@remitward.com"
                  className="text-xs font-medium text-brand-700 hover:underline"
                >
                  hello@remitward.com
                </a>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <Clock className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" />
              <div>
                <div className="text-xs font-semibold text-ink">Response Window</div>
                <p className="text-xs text-ink-muted">Sunday – Thursday, 09:00 – 18:00 AST (UTC+3)</p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              <div>
                <div className="text-xs font-semibold text-ink">Security &amp; Enterprise Requests</div>
                <p className="text-xs text-ink-muted">
                  Architecture reviews and custom multi-entity entitlement plans welcome.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Inquiry Form */}
        <div className="lg:col-span-7">
          <div className="rounded-2xl border border-line bg-surface p-6 shadow-xs sm:p-8">
            {submittedMessage ? (
              <div className="space-y-4 py-8 text-center">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
                  <CheckCircle2 className="h-6 w-6" />
                </div>
                <h2 className="text-lg font-bold text-ink">Message received</h2>
                <p className="mx-auto max-w-md text-xs leading-relaxed text-ink-muted">
                  {submittedMessage}
                </p>
                <div className="pt-2">
                  <a
                    href={`mailto:hello@remitward.com?subject=${encodeURIComponent(`[RemitWard] ${topic} — ${company || name}`)}&body=${encodeURIComponent(message)}`}
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-md border border-line bg-canvas px-4 py-2 text-xs font-semibold text-ink hover:bg-slate-100"
                  >
                    <MessageSquare className="h-3.5 w-3.5 text-brand-600" />
                    Also Open in Email Client
                  </a>
                </div>
              </div>
            ) : (
              <form
                onSubmit={(e) => {
                  void handleSubmit(e);
                }}
                className="space-y-4"
              >
                {error ? (
                  <div className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-800">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{error}</span>
                  </div>
                ) : null}

                {/* Hidden Anti-Spam Honeypot */}
                <div className="hidden" aria-hidden="true">
                  <label htmlFor="contact-website">Leave this field empty</label>
                  <input
                    id="contact-website"
                    type="text"
                    name="website"
                    tabIndex={-1}
                    autoComplete="off"
                    value={website}
                    onChange={(e) => setWebsite(e.target.value)}
                  />
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wide text-ink-muted">
                      Your Name *
                    </label>
                    <input
                      type="text"
                      required
                      minLength={2}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="mt-1 block w-full rounded-md border border-line px-3 py-2 text-sm text-ink focus:border-brand-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wide text-ink-muted">
                      Work Email *
                    </label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="mt-1 block w-full rounded-md border border-line px-3 py-2 text-sm text-ink focus:border-brand-600 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wide text-ink-muted">
                      Company Name
                    </label>
                    <input
                      type="text"
                      value={company}
                      onChange={(e) => setCompany(e.target.value)}
                      className="mt-1 block w-full rounded-md border border-line px-3 py-2 text-sm text-ink focus:border-brand-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wide text-ink-muted">
                      Topic *
                    </label>
                    <select
                      value={topic}
                      onChange={(e) => setTopic(e.target.value)}
                      className="mt-1 block w-full rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-brand-600 focus:outline-none"
                    >
                      {CONTACT_TOPICS.map((item) => (
                        <option key={item} value={item}>
                          {item}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wide text-ink-muted">
                    How can we help? *
                  </label>
                  <textarea
                    rows={4}
                    required
                    minLength={10}
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder="Tell us about your invoicing volume, team size, or custom workflow requirements..."
                    className="mt-1 block w-full rounded-md border border-line px-3 py-2 text-sm text-ink focus:border-brand-600 focus:outline-none"
                  />
                </div>

                <div className="flex justify-end pt-2">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex min-h-11 items-center rounded-md bg-brand-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-brand-700 disabled:opacity-60"
                  >
                    {submitting ? 'Sending…' : 'Send Message'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}