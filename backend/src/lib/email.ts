import nodemailer from 'nodemailer';

export interface EmailDeliveryResult {
  delivered: boolean;
  provider: 'resend' | 'smtp';
  messageId?: string;
}

export class EmailDeliveryError extends Error {
  code: string;
  status: number;

  constructor(message: string, code = 'EMAIL_DELIVERY_FAILED', status = 503) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

export function isEduRestricted(): boolean {
  return process.env.RESTRICT_TO_EDU_EMAIL === 'true';
}

export function getEmailProviderStatus(): {
  configured: boolean;
  provider: 'resend' | 'smtp' | 'none';
  from: string | null;
} {
  const resendKey = process.env.RESEND_API_KEY?.trim() ?? '';
  const hasResend =
    resendKey.length > 8 && !resendKey.toLowerCase().includes('your_');
  const hasSmtp = Boolean(
    process.env.SMTP_HOST?.trim() &&
      process.env.SMTP_USER?.trim() &&
      process.env.SMTP_PASS?.trim()
  );
  const from =
    process.env.EMAIL_FROM?.trim() ||
    process.env.SMTP_FROM?.trim() ||
    process.env.SMTP_USER?.trim() ||
    null;

  if (hasResend) return { configured: true, provider: 'resend', from: from || 'onboarding@resend.dev' };
  if (hasSmtp) return { configured: true, provider: 'smtp', from };
  return { configured: false, provider: 'none', from: null };
}

export function isAllowedEmailDomain(email: string): { allowed: boolean; reason?: string } {
  const normalized = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
    return { allowed: false, reason: 'Please enter a valid email address.' };
  }
  if (isEduRestricted() && !normalized.endsWith('.edu')) {
    return {
      allowed: false,
      reason: 'Institutional restriction: only .edu email addresses can register.',
    };
  }
  return { allowed: true };
}

function buildVerificationEmailHtml(params: { name: string; code: string; verifyUrl: string }): string {
  const safeName = params.name.replace(/[<>&"']/g, '');
  return `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 520px; margin: 0 auto; padding: 28px 24px; background: #f8fafc; border-radius: 12px; border: 1px solid #e2e8f0;">
      <div style="font-size: 18px; font-weight: 800; color: #0f172a; margin-bottom: 6px;">EDMO 360 · Connected University</div>
      <p style="font-size: 14px; color: #475569; margin: 0 0 20px;">Verify your email address to access the Campaign Planner.</p>
      <div style="background: #ffffff; border: 1px solid #e2e8f0; border-radius: 10px; padding: 20px; text-align: center; margin-bottom: 20px;">
        <div style="font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: #64748b; margin-bottom: 8px;">Hi ${safeName}, your verification code is</div>
        <div style="font-size: 32px; font-weight: 800; letter-spacing: 0.25em; color: #4f46e5; font-family: ui-monospace, Menlo, monospace;">${params.code}</div>
        <div style="font-size: 12px; color: #64748b; margin-top: 10px;">This code expires in 15 minutes.</div>
      </div>
      <div style="text-align: center; margin-bottom: 18px;">
        <a href="${params.verifyUrl}" style="display: inline-block; background: #4f46e5; color: #ffffff; text-decoration: none; font-weight: 600; font-size: 14px; padding: 11px 22px; border-radius: 8px;">Verify Email Address</a>
      </div>
      <p style="font-size: 12px; color: #64748b; margin: 0;">If you did not create this account, you can safely ignore this email.</p>
    </div>
  `.trim();
}

export async function sendVerificationEmail(params: {
  to: string;
  name: string;
  code: string;
  token: string;
}): Promise<EmailDeliveryResult> {
  const status = getEmailProviderStatus();
  if (!status.configured) {
    throw new EmailDeliveryError(
      'Email service is not configured yet. Add RESEND_API_KEY (recommended) or SMTP_HOST/SMTP_USER/SMTP_PASS to backend/.env.',
      'EMAIL_DELIVERY_NOT_CONFIGURED',
      503
    );
  }

  const clientBase = (process.env.CLIENT_URL || 'http://localhost:5173')
    .split(',')[0]!
    .trim()
    .replace(/\/$/, '');
  const verifyUrl = `${clientBase}/?verify_token=${encodeURIComponent(params.token)}`;
  const subject = `${params.code} is your EDMO 360 verification code`;
  const text = `Hi ${params.name},\n\nYour EDMO 360 verification code is: ${params.code}\n\nOr verify using this link:\n${verifyUrl}\n\nThis code expires in 15 minutes.`;
  const html = buildVerificationEmailHtml({ name: params.name, code: params.code, verifyUrl });

  // Option 1: Resend HTTP API (works on all cloud hosts including Render/Railway/Vercel)
  if (status.provider === 'resend') {
    const apiKey = process.env.RESEND_API_KEY!.trim();
    const from = status.from || 'EDMO 360 <onboarding@resend.dev>';
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ from, to: [params.to], subject, html, text }),
    });

    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      console.error('[Email Service] Resend API error:', res.status, errBody);
      throw new EmailDeliveryError(
        'Failed to deliver verification email via Resend. Check RESEND_API_KEY and EMAIL_FROM.',
        'EMAIL_DELIVERY_FAILED',
        502
      );
    }

    const data = (await res.json().catch(() => ({}))) as { id?: string };
    return { delivered: true, provider: 'resend', messageId: data.id };
  }

  // Option 2: Standard SMTP via nodemailer (Gmail App Password, Brevo, Mailtrap, SES, etc.)
  const port = Number(process.env.SMTP_PORT) || 587;
  const secure = process.env.SMTP_SECURE === 'true' || port === 465;
  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST!.trim(),
    port,
    secure,
    auth: {
      user: process.env.SMTP_USER!.trim(),
      pass: process.env.SMTP_PASS!.trim(),
    },
  });

  try {
    const info = await transporter.sendMail({
      from: status.from || `EDMO 360 <${process.env.SMTP_USER!.trim()}>`,
      to: params.to,
      subject,
      text,
      html,
    });
    return { delivered: true, provider: 'smtp', messageId: info.messageId };
  } catch (err) {
    console.error('[Email Service] SMTP error:', err);
    throw new EmailDeliveryError(
      'Failed to deliver verification email via SMTP. Check SMTP_HOST, SMTP_PORT, SMTP_USER, and SMTP_PASS.',
      'EMAIL_DELIVERY_FAILED',
      502
    );
  }
}
