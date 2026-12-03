import { type NextRequest } from 'next/server';
import { updateSessionAndProtectRoutes } from '@/lib/supabase/middleware';

export async function middleware(request: NextRequest) {
  return await updateSessionAndProtectRoutes(request);
}

export const config = {
  matcher: [
    /*
     * 攔截所有頁面路由，排除靜態資源、圖片與 auth callback
     */
    '/((?!_next/static|_next/image|favicon.ico|auth/callback|api/auth|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};
