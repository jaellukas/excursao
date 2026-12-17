import { NextResponse } from "next/server";
import { clearSessionCookie, getSessionUser } from "@/lib/auth";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
};

async function logoutHandler() {
  await clearSessionCookie();
  const res = NextResponse.json({ ok: true }, { headers: NO_STORE_HEADERS });
  res.cookies.set("excursaopay_session", "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: process.env.NODE_ENV === "production",
    maxAge: 0,
    expires: new Date(0),
  });
  return res;
}

export async function POST() {
  return logoutHandler();
}

export async function DELETE() {
  return logoutHandler();
}

export async function GET() {
  const user = await getSessionUser();
  return NextResponse.json({ user }, { headers: NO_STORE_HEADERS });
}
