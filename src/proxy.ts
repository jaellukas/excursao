import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const NO_STORE = "no-store, no-cache, must-revalidate, max-age=0";

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const token = request.cookies.get("excursaopay_session")?.value;

  if (pathname.startsWith("/painel") && !token) {
    const redirectRes = NextResponse.redirect(
      new URL("/?tab=login", request.url)
    );
    redirectRes.headers.set("Cache-Control", NO_STORE);
    return redirectRes;
  }

  const res = NextResponse.next();
  res.headers.set("Cache-Control", NO_STORE);
  return res;
}

export const config = {
  matcher: ["/painel/:path*", "/admin/:path*"],
};
