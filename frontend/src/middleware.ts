import { NextResponse, type NextRequest } from 'next/server';

/**
 * Cheap edge guard: no session cookie → login page. The backend still verifies the JWT
 * and role on every API call; pages also redirect when the API answers 401/403.
 *   /            painter app   → /login
 *   /admin/*     manager panel → /admin (manager login)
 */
export function middleware(req: NextRequest) {
  if (req.cookies.get('arko_token')?.value) return NextResponse.next();

  const { pathname } = req.nextUrl;
  const url = req.nextUrl.clone();
  url.search = '';
  url.pathname = pathname.startsWith('/admin/') ? '/admin' : '/login';
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ['/', '/admin/:path+'],
};
