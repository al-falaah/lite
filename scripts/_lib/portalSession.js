// Sign in to the portal from a script, as a person.
//
// The first time, an Edge window opens on the portal and the user signs in
// there; this code never sees the password. The browser profile is kept outside
// the project, so later runs reuse that sign-in without a window. Requests are
// made with the signed-in user's own access, so the portal's rules still apply.
// No .env file or service key is used.

import path from 'node:path';
import { homedir } from 'node:os';
import { chromium } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';

const SITE = 'https://www.tftmadrasah.nz';
const PROFILE = path.join(process.env.LOCALAPPDATA || homedir(), 'tft-portal-publisher', 'browser');
const AUTHOR_ROLES = ['director', 'academic_dean'];

// The public API address and key are taken from the site's own requests.
async function openSite({ headless, waitMs }) {
  const ctx = await chromium.launchPersistentContext(PROFILE, { channel: 'msedge', headless, viewport: null });
  try {
    let api = null;
    ctx.on('request', (r) => {
      const key = r.headers().apikey;
      const url = new URL(r.url());
      if (key && url.protocol === 'https:' && url.hostname.endsWith('.supabase.co')) api = { url: url.origin, key };
    });
    const page = ctx.pages()[0] || await ctx.newPage();
    await page.goto(`${SITE}/${headless ? 'admin' : 'login'}`);
    const end = Date.now() + waitMs;
    while (Date.now() < end) {
      const session = await page.evaluate(() => {
        const k = Object.keys(localStorage).find((x) => /^sb-.+-auth-token$/.test(x));
        try { return k ? JSON.parse(localStorage.getItem(k)) : null; } catch { return null; }
      }).catch(() => null); // the page is navigating
      if (api && session?.access_token && session.expires_at * 1000 > Date.now() + 120000) {
        return { ...api, token: session.access_token, userId: session.user.id };
      }
      await new Promise((r) => { setTimeout(r, 500); });
    }
    return null;
  } finally {
    await ctx.close().catch(() => {});
  }
}

/** { supabase, userId } for a signed-in director or academic dean. */
export async function portalSession({ login = false } = {}) {
  const s = await openSite(login ? { headless: false, waitMs: 9 * 60000 } : { headless: true, waitMs: 25000 });
  if (!s) throw new Error(login ? 'No sign-in was completed.' : 'Not signed in. Run: node scripts/publishWeek.js login');
  const supabase = createClient(s.url, s.key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${s.token}` } },
  });
  const { data, error } = await supabase.from('profiles').select('role').eq('id', s.userId).maybeSingle();
  if (error) throw error;
  if (!AUTHOR_ROLES.includes(data?.role)) throw new Error('This account cannot edit lessons. Sign in as a director or academic dean.');
  return { supabase, userId: s.userId };
}
