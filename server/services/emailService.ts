import nodemailer from 'nodemailer';
import type { Transporter } from 'nodemailer';

export interface EmailSendResult {
  success: boolean;
  provider: 'resend' | 'brevo' | 'gmail' | 'smtp' | 'ethereal' | 'none';
  messageId?: string;
  previewUrl?: string;
  error?: string;
}

let cachedTransporter: Transporter | null = null;
let cachedEtherealTransporter: Transporter | null = null;

/**
 * Escapes HTML characters for safe template rendering.
 */
function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

/**
 * Gets or initializes a Nodemailer transporter for Gmail or Custom SMTP.
 */
function getSmtpTransporter(): Transporter | null {
  if (cachedTransporter) return cachedTransporter;

  const gmailUser = process.env.GMAIL_USER?.trim();
  const gmailPass = process.env.GMAIL_APP_PASSWORD?.replace(/\s+/g, '');

  if (gmailUser && gmailPass) {
    cachedTransporter = nodemailer.createTransport({
      service: 'gmail',
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 15000,
      auth: {
        user: gmailUser,
        pass: gmailPass,
      },
    });
    return cachedTransporter;
  }

  const host = process.env.SMTP_HOST?.trim();
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS;

  if (host && user && pass) {
    const port = parseInt(process.env.SMTP_PORT || '587', 10);
    const secure = process.env.SMTP_SECURE === 'true' || port === 465;

    cachedTransporter = nodemailer.createTransport({
      host,
      port,
      secure,
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 15000,
      auth: { user, pass },
    });
    return cachedTransporter;
  }

  return null;
}

export interface PasswordResetEmailOptions {
  to: string;
  name: string;
  code: string;
}

/**
 * Generates an HTML email template for UniMart password reset verification.
 */
export function generatePasswordResetEmailHtml(options: PasswordResetEmailOptions): string {
  const { name, code } = options;
  const currentYear = new Date().getFullYear();
  return `
<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><title>UniMart Password Reset</title></head>
<body style="margin:0;padding:24px;background-color:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  <div style="max-width:540px;margin:0 auto;background:#ffffff;border-radius:16px;padding:32px;border:1px solid #e2e8f0;">
    <h2 style="margin:0 0 12px;color:#064e3b;">UniMart Password Reset</h2>
    <p style="color:#334155;font-size:14px;line-height:22px;">Hello <strong>${escapeHtml(name)}</strong>,</p>
    <p style="color:#475569;font-size:14px;line-height:22px;">Use the 6-digit reset code below to set a new password. This code expires in 15 minutes.</p>
    <div style="margin:20px 0;padding:18px;text-align:center;background:#ecfdf5;border:2px dashed #059669;border-radius:12px;font-family:monospace;font-size:32px;font-weight:800;letter-spacing:8px;color:#065f46;">
      ${escapeHtml(code)}
    </div>
    <p style="color:#64748b;font-size:12px;">If you did not request a password reset, you can safely ignore this email.</p>
    <p style="color:#94a3b8;font-size:11px;margin-top:20px;">&copy; ${currentYear} UniMart Campus Community</p>
  </div>
</body>
</html>`.trim();
}

export async function sendPasswordResetEmail(options: PasswordResetEmailOptions): Promise<EmailSendResult> {
  if (!options.to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(options.to)) {
    return { success: false, provider: 'none', error: `Invalid recipient email address: "${options.to}".` };
  }

  const subject = 'UniMart Password Reset Code';
  const html = generatePasswordResetEmailHtml(options);
  const text = `Your UniMart password reset code is: ${options.code}. It expires in 15 minutes.`;

  if (process.env.RESEND_API_KEY) {
    try {
      const from = process.env.RESEND_FROM || process.env.EMAIL_FROM || 'UniMart <onboarding@resend.dev>';
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.RESEND_API_KEY}` },
        body: JSON.stringify({ from, to: [options.to], subject, html, text }),
      });
      const data = (await res.json().catch(() => ({}))) as any;
      if (!res.ok) return { success: false, provider: 'resend', error: data?.message || `Status ${res.status}` };
      return { success: true, provider: 'resend', messageId: data.id || 'resend-ok' };
    } catch (err: any) {
      return { success: false, provider: 'resend', error: err.message };
    }
  }

  if (process.env.BREVO_API_KEY) {
    try {
      const rawSender = (process.env.BREVO_FROM || process.env.EMAIL_FROM || 'no-reply@unimart.edu').trim();
      const angleMatch = rawSender.match(/^(.*?)\s*<([^>]+)>$/);
      const senderName = angleMatch && angleMatch[1].trim() ? angleMatch[1].trim().replace(/^["']|["']$/g, '') : 'UniMart Support';
      const senderEmail = angleMatch ? angleMatch[2].trim() : rawSender;
      const res = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'api-key': process.env.BREVO_API_KEY },
        body: JSON.stringify({ sender: { name: senderName, email: senderEmail }, to: [{ email: options.to, name: options.name }], subject, htmlContent: html, textContent: text }),
      });
      const data = (await res.json().catch(() => ({}))) as any;
      if (!res.ok) return { success: false, provider: 'brevo', error: data?.message || `Status ${res.status}` };
      return { success: true, provider: 'brevo', messageId: data.messageId || 'brevo-ok' };
    } catch (err: any) {
      return { success: false, provider: 'brevo', error: err.message };
    }
  }

  const transporter = getSmtpTransporter();
  if (transporter) {
    try {
      const isGmail = !!(process.env.GMAIL_USER || process.env.SMTP_HOST?.includes('gmail'));
      const from = process.env.EMAIL_FROM || process.env.SMTP_FROM || (isGmail ? process.env.GMAIL_USER : 'UniMart <no-reply@unimart.edu>');
      const info = await transporter.sendMail({ from, to: options.to, subject, text, html });
      return { success: true, provider: isGmail ? 'gmail' : 'smtp', messageId: info.messageId };
    } catch (err: any) {
      return { success: false, provider: 'smtp', error: err.message };
    }
  }

  if (process.env.NODE_ENV === 'production') {
    return { success: false, provider: 'none', error: 'No email provider configured in production.' };
  }

  try {
    if (!cachedEtherealTransporter) {
      const testAccount = await nodemailer.createTestAccount();
      cachedEtherealTransporter = nodemailer.createTransport({
        host: 'smtp.ethereal.email',
        port: 587,
        secure: false,
        auth: { user: testAccount.user, pass: testAccount.pass },
      });
    }
    const info = await cachedEtherealTransporter.sendMail({
      from: '"UniMart Support" <no-reply@unimart.edu>',
      to: options.to,
      subject,
      text,
      html,
    });
    const previewUrl = nodemailer.getTestMessageUrl(info) || undefined;
    if (previewUrl) {
      console.log(`[EmailService] [DEVELOPMENT] Password reset email preview: ${previewUrl}`);
    }
    return { success: true, provider: 'ethereal', messageId: info.messageId, previewUrl };
  } catch (err: any) {
    return { success: false, provider: 'ethereal', error: err.message };
  }
}

