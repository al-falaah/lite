// Shared email layout for The FastTrack Madrasah.
// Table-based with inline styles so it renders the same in Gmail, Outlook and Apple Mail.
// Every email: logo, heading, body blocks, sign-off, footer.

export const SITE = 'https://www.tftmadrasah.nz';
export const LOGO_URL = `${SITE}/email/logo.png`; // 476x132 PNG, shown at 144px wide

const C = {
  ink: '#111827',
  text: '#374151',
  muted: '#6b7280',
  rule: '#e5e7eb',
  panel: '#f9fafb',
  page: '#f3f4f6',
  wine: '#67262f',
  wineInk: '#ffffff',
};
const FONT = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

/** Escape user-supplied text before putting it in HTML. */
export function esc(v: unknown): string {
  return String(v ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/** Paragraph. Pass trusted HTML; escape user values with esc(). */
export function p(html: string, opts: { muted?: boolean; small?: boolean } = {}): string {
  const size = opts.small ? 13 : 15;
  const color = opts.muted ? C.muted : C.text;
  return `<p style="margin:0 0 16px;font-family:${FONT};font-size:${size}px;line-height:1.6;color:${color};">${html}</p>`;
}

/** Section heading inside the body. */
export function h(text: string): string {
  return `<p style="margin:28px 0 10px;font-family:${FONT};font-size:13px;font-weight:600;letter-spacing:.04em;text-transform:uppercase;color:${C.muted};">${text}</p>`;
}

/** Primary button. */
export function button(label: string, url: string): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 24px;">
  <tr><td bgcolor="${C.wine}" style="border-radius:8px;">
    <a href="${url}" target="_blank" style="display:inline-block;padding:12px 22px;font-family:${FONT};font-size:15px;font-weight:600;color:${C.wineInk};text-decoration:none;border-radius:8px;">${label}</a>
  </td></tr>
</table>`;
}

/** Key/value table, e.g. [['Student ID', 'S123'], ['Program', 'TMP']]. Values are trusted HTML. */
export function details(rows: Array<[string, string] | null | false | undefined>): string {
  const body = rows.filter(Boolean).map((r, i, all) => {
    const [k, v] = r as [string, string];
    const border = i < all.length - 1 ? `border-bottom:1px solid ${C.rule};` : '';
    return `<tr>
      <td style="padding:10px 16px;${border}font-family:${FONT};font-size:14px;color:${C.muted};width:40%;vertical-align:top;">${k}</td>
      <td style="padding:10px 16px;${border}font-family:${FONT};font-size:14px;color:${C.ink};vertical-align:top;">${v}</td>
    </tr>`;
  }).join('');
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 24px;border:1px solid ${C.rule};border-radius:8px;border-collapse:separate;">${body}</table>`;
}

/** Grey panel for notes, quoted messages, instructions. */
export function panel(html: string): string {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 24px;">
  <tr><td style="background:${C.panel};border:1px solid ${C.rule};border-radius:8px;padding:16px;font-family:${FONT};font-size:14px;line-height:1.6;color:${C.text};">${html}</td></tr>
</table>`;
}

/** Monospace value, e.g. a code or ID. */
export function code(text: string): string {
  return `<span style="font-family:SFMono-Regular,Menlo,Consolas,monospace;font-size:15px;font-weight:600;color:${C.ink};">${text}</span>`;
}

/** Bulleted or numbered list. Items are trusted HTML. */
export function list(items: string[], ordered = false): string {
  const tag = ordered ? 'ol' : 'ul';
  const li = items.map((i) => `<li style="margin:0 0 8px;">${i}</li>`).join('');
  return `<${tag} style="margin:0 0 20px;padding-left:22px;font-family:${FONT};font-size:15px;line-height:1.6;color:${C.text};">${li}</${tag}>`;
}

/** Link styled for the body. */
export function a(label: string, url: string): string {
  return `<a href="${url}" style="color:${C.wine};text-decoration:underline;">${label}</a>`;
}

/** Standard sign-off. */
export function signoff(name = 'The FastTrack Madrasah'): string {
  return `<p style="margin:28px 0 0;font-family:${FONT};font-size:15px;line-height:1.6;color:${C.text};">Jazākumullāhu khayran,<br><span style="color:${C.ink};font-weight:600;">${name}</span></p>`;
}

/**
 * Itemised order table with subtotal, shipping and total.
 * items: [{ name, qty, unit, line }] with money already formatted; name is escaped here.
 */
export function orderTable(
  items: Array<{ name: string; qty: number; unit: string; line: string }>,
  totals: { subtotal: string; shipping: string; total: string },
): string {
  const cell = `font-family:${FONT};font-size:14px;color:${C.ink};`;
  const rows = items.map((it) => `<tr>
    <td style="padding:12px 16px;border-bottom:1px solid ${C.rule};${cell}">${esc(it.name)}<br><span style="font-size:13px;color:${C.muted};">${it.qty} × ${it.unit}</span></td>
    <td align="right" style="padding:12px 16px;border-bottom:1px solid ${C.rule};${cell}white-space:nowrap;vertical-align:top;">${it.line}</td>
  </tr>`).join('') || `<tr><td colspan="2" style="padding:12px 16px;border-bottom:1px solid ${C.rule};${cell}color:${C.muted};">No items</td></tr>`;
  const sum = (k: string, v: string, strong = false) => `<tr>
    <td style="padding:${strong ? '10px' : '6px'} 16px;${cell}${strong ? 'font-weight:600;' : `color:${C.muted};`}">${k}</td>
    <td align="right" style="padding:${strong ? '10px' : '6px'} 16px;${cell}${strong ? 'font-weight:600;' : ''}white-space:nowrap;">${v}</td>
  </tr>`;
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 24px;border:1px solid ${C.rule};border-radius:8px;border-collapse:separate;">
  ${rows}
  <tr><td colspan="2" style="height:6px;"></td></tr>
  ${sum('Subtotal', totals.subtotal)}
  ${sum('Shipping', totals.shipping)}
  ${sum('Total', totals.total, true)}
</table>`;
}

/**
 * Full email document.
 *   preheader  inbox preview text (hidden in the body)
 *   heading    main title under the logo
 *   body       HTML built from the helpers above
 *   footerNote optional small line above the footer (e.g. why they got it, unsubscribe)
 */
export function renderEmail(opts: { preheader?: string; heading: string; body: string; footerNote?: string }): string {
  const year = new Date().getFullYear();
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${esc(opts.heading)}</title>
</head>
<body style="margin:0;padding:0;background:${C.page};">
${opts.preheader ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${esc(opts.preheader)}</div>` : ''}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${C.page}">
  <tr><td align="center" style="padding:32px 12px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;">
      <tr><td bgcolor="#ffffff" style="background:#ffffff;border:1px solid ${C.rule};border-radius:12px;padding:28px 28px 32px;">
        <a href="${SITE}" target="_blank"><img src="${LOGO_URL}" width="144" height="40" alt="The FastTrack Madrasah" style="display:block;border:0;width:144px;height:auto;margin:0 0 28px;"></a>
        <h1 style="margin:0 0 20px;font-family:${FONT};font-size:22px;line-height:1.3;font-weight:600;color:${C.ink};">${opts.heading}</h1>
        ${opts.body}
      </td></tr>
      <tr><td style="padding:20px 4px 0;font-family:${FONT};font-size:12px;line-height:1.6;color:${C.muted};">
        ${opts.footerNote ? `<p style="margin:0 0 8px;">${opts.footerNote}</p>` : ''}
        <p style="margin:0;">The FastTrack Madrasah · New Zealand · <a href="mailto:salam@tftmadrasah.nz" style="color:${C.muted};">salam@tftmadrasah.nz</a> · <a href="${SITE}" style="color:${C.muted};">tftmadrasah.nz</a></p>
        <p style="margin:4px 0 0;">© ${year} The FastTrack Madrasah</p>
      </td></tr>
    </table>
  </td></tr>
</table>
</body>
</html>`;
}
