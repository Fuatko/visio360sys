import { NextRequest, NextResponse } from 'next/server';
import { adminClient, devhubRedirect, exchangeDevhubCode, isDevhub, listCompanies, OAUTH_COOKIE, parasutEnv, readOAuth } from '@/lib/parasut-server';

export const dynamic = 'force-dynamic';

// Paraşüt DevHub dönüş adresi (Redirect URL). Başvuruda kayıtlıdır; yolunu değiştirmeyin.
export async function GET(request: NextRequest) {
  const base = isDevhub() ? devhubRedirect() : request.url;
  const back = (mesaj?: string) => {
    const u = new URL('/integrations', base);
    u.searchParams.set('parasut', mesaj ? 'hata' : 'ok');
    if (mesaj) u.searchParams.set('mesaj', mesaj);
    const res = NextResponse.redirect(u);
    res.cookies.set(OAUTH_COOKIE, '', { httpOnly: true, secure: true, sameSite: 'lax', path: '/api/parasut', maxAge: 0 });
    return res;
  };
  const env = parasutEnv();
  if (!isDevhub() || env.missing.length) return back('Paraşüt sunucu ayarları eksik.');
  const q = request.nextUrl.searchParams;
  const s = readOAuth(request.cookies.get(OAUTH_COOKIE)?.value, q.get('state'));
  if (!s) return back('Bağlantı isteğinin süresi doldu veya doğrulanamadı. Yeniden deneyin.');
  const code = q.get('code');
  if (q.get('error') || !code) return back('Paraşüt izni verilmedi.');
  try {
    const t = await exchangeDevhubCode(code, s.verifier);
    const admin = adminClient();
    const { error } = await admin.from('parasut_connections').upsert({ organization_id: s.orgId, ...t, connected_by: s.userId, connected_at: new Date().toISOString() }, { onConflict: 'organization_id' });
    if (error) return back('Kayıt hatası: ' + error.message);
    const companies = await listCompanies(admin, { organization_id: s.orgId, company_id: null, ...t }).catch(() => []);
    if (companies.length === 1) await admin.from('parasut_connections').update({ company_id: companies[0].id, company_name: companies[0].name }).eq('organization_id', s.orgId);
    return back();
  } catch (e: any) { return back(e.message); }
}
