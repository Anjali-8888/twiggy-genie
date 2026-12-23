import { type NextRequest, NextResponse } from "next/server";
import { getDb } from "@/db";
import { revokeToken } from "@/server/auth";
import { SESSION_COOKIE } from "@/server/http";

export async function POST(request: NextRequest) {
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  if (token) await revokeToken(getDb(), token);

  const response = NextResponse.json({ ok: true });
  response.cookies.delete(SESSION_COOKIE);
  return response;
}
