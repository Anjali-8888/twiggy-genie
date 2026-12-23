import type { NextRequest } from "next/server";
import { getDb } from "@/db";
import { loginSchema } from "@/lib/validation";
import { checkLogin } from "@/server/auth";
import { errorResponse, readBody, sessionResponse } from "@/server/http";

export async function POST(request: NextRequest) {
  const { data, response } = await readBody(request, loginSchema);
  if (response) return response;

  const userId = await checkLogin(getDb(), data);
  if (!userId) return errorResponse(401, "Wrong email or password.");
  return sessionResponse(userId);
}
