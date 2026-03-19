import type { NextRequest } from "next/server"
import { NextResponse } from "next/server"

export function proxy(request: NextRequest) {
  const rewriteUrl = request.nextUrl.clone()
  rewriteUrl.pathname = "/"
  return NextResponse.rewrite(rewriteUrl)
}

export const config = {
  matcher: [
    "/post/:path*",
    "/u/:path*",
    "/tag/:path*",
    "/settings",
    "/notifications",
  ],
}
