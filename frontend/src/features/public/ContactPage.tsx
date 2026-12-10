import { useState, type FormEvent } from 'react';
import { CheckCircle2, Clock, Mail, MessageSquare, ShieldCheck } from 'lucide-react';

export function ContactPage() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [company, setCompany] = useState('');
  const [topic, setTopic] = useState('Product & Onboarding');
  const [message, setMessage] = useState('');
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
  };

  return (
    <div className="py-14 lg:py-20">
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
              Questions about CSV migration, custom Growth/Scale seat overrides, or security governance? Reach out directly and a product specialist will respond within one business day.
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
                <div className="text-xs font-semibold text-ink">Security &amp; Compliance Inquiries</div>
                <p className="text-xs text-ink-muted">
                  Architecture reviews and custom enterprise entitlement requests welcome.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Inquiry Form */}
        <div className="lg:col-span-7">
          <div className="rounded-2xl border border-line bg-surface p-6 shadow-xs sm:p-8">
            {submitted ? (
              <div className="space-y-4 py-8 text-center">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
                  <CheckCircle2 className="h-6 w-6" />
                </div>
                <h2 className="text-lg font-bold text-ink">Message received</h2>
                <p className="mx-auto max-w-md text-xs leading-relaxed text-ink-muted">
                  Thanks, <strong>{name}</strong>. We have logged your inquiry regarding{' '}
                  <strong>{topic}</strong> and will reply to <strong>{email}</strong> shortly.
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
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wide text-ink-muted">
                      Your Name *
                    </label>
                    <input
                      type="text"
                      required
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
                      Topic
                    </label>
                    <select
                      value={topic}
                      onChange={(e) => setTopic(e.target.value)}
                      className="mt-1 block w-full rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-brand-600 focus:outline-none"
                    >
                      <option>Product &amp; Onboarding</option>
                      <option>Growth / Scale Plan Inquiry</option>
                      <option>CSV Migration Assistance</option>
                      <option>Security &amp; Compliance</option>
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
                    placeholder="Tell us about your invoicing volume, team size, or questions..."
                    className="mt-1 block w-full rounded-md border border-line px-3 py-2 text-sm text-ink focus:border-brand-600 focus:outline-none"
                  />
                </div>

                <div className="flex justify-end pt-2">
                  <button
                    type="submit"
                    className="inline-flex min-h-11 items-center rounded-md bg-brand-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-brand-700"
                  >
                    Send Message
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