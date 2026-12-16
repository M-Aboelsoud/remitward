<?php

declare(strict_types=1);

namespace App\Support\Mail;

use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Throwable;

final class TransactionalMailService
{
    public function send(
        string $toEmail,
        string $subject,
        string $heading,
        string $bodyText,
        ?string $ctaLabel = null,
        ?string $ctaUrl = null,
        ?string $replyTo = null,
    ): bool {
        $driver = (string) config('remitward.mail.driver', 'log');
        $fromEmail = (string) config('remitward.mail.default_from_email', 'billing@remitward.com');
        $fromName = (string) config('remitward.mail.default_from_name', 'RemitWard');

        $plainText = $bodyText;
        if ($ctaLabel !== null && $ctaUrl !== null) {
            $plainText .= "\n\n{$ctaLabel}: {$ctaUrl}";
        }

        if ($driver !== 'resend') {
            Log::info('RemitWard transactional email (log driver)', [
                'to' => $toEmail,
                'reply_to' => $replyTo,
                'subject' => $subject,
                'cta_url' => $ctaUrl,
                'text' => $plainText,
            ]);

            return true;
        }

        $apiKey = config('remitward.mail.resend_api_key');

        if (! is_string($apiKey) || trim($apiKey) === '') {
            Log::warning('Resend API key missing for transactional email', ['subject' => $subject]);

            return false;
        }

        $payload = [
            'from' => "{$fromName} <{$fromEmail}>",
            'to' => [$toEmail],
            'subject' => $subject,
            'text' => $plainText,
            'html' => $this->renderHtml($heading, $bodyText, $ctaLabel, $ctaUrl),
        ];

        if ($replyTo !== null && trim($replyTo) !== '') {
            $payload['reply_to'] = trim($replyTo);
        }

        try {
            $response = Http::timeout(10)
                ->withToken($apiKey)
                ->post('https://api.resend.com/emails', $payload);

            return $response->successful();
        } catch (Throwable $e) {
            Log::warning('Transactional email dispatch failed', [
                'subject' => $subject,
                'error' => $e->getMessage(),
            ]);

            return false;
        }
    }

    private function renderHtml(
        string $heading,
        string $bodyText,
        ?string $ctaLabel,
        ?string $ctaUrl,
    ): string {
        $safeHeading = e($heading);
        $safeBody = nl2br(e($bodyText));
        $buttonHtml = '';

        if ($ctaLabel !== null && $ctaUrl !== null) {
            $safeLabel = e($ctaLabel);
            $safeUrl = e($ctaUrl);
            $buttonHtml = <<<HTML
            <p style="margin:24px 0;">
              <a href="{$safeUrl}" style="display:inline-block;background:#1d4ed8;color:#ffffff;text-decoration:none;font-weight:600;font-size:14px;padding:12px 22px;border-radius:8px;">
                {$safeLabel}
              </a>
            </p>
            <p style="margin:0 0 8px 0;font-size:12px;color:#64748b;word-break:break-all;">
              Or copy this link into your browser: {$safeUrl}
            </p>
            HTML;
        }

        return <<<HTML
        <!doctype html>
        <html lang="en">
        <body style="margin:0;padding:24px;background:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#0f172a;">
          <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
            <div style="padding:20px 24px;border-bottom:1px solid #e2e8f0;background:#1d4ed8;color:#ffffff;font-weight:700;font-size:16px;letter-spacing:-0.01em;">
              RemitWard
            </div>
            <div style="padding:28px 24px;">
              <h1 style="margin:0 0 14px 0;font-size:19px;line-height:1.3;color:#0f172a;">{$safeHeading}</h1>
              <div style="font-size:14px;line-height:1.65;color:#334155;">{$safeBody}</div>
              {$buttonHtml}
            </div>
            <div style="padding:16px 24px;border-top:1px solid #e2e8f0;background:#f8fafc;font-size:12px;color:#64748b;">
            <p style="margin:0 0 8px 0;">
                Sent by RemitWard Accounts Receivable · If you did not expect this message, you can safely ignore it.
            </p>
            <a href="https://remitward.com" style="color:#1d4ed8;text-decoration:none;font-weight:600;">
                Visit RemitWard
            </a>
            </div>
          </div>
        </body>
        </html>
        HTML;
    }
}
