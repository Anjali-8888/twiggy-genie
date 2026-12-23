import type { NextRequest } from "next/server";
import { getDb } from "@/db";
import { signupSchema } from "@/lib/validation";
import { createUser } from "@/server/auth";
import { errorResponse, readBody, sessionResponse } from "@/server/http";

export async function POST(request: NextRequest) {
  const { data, response } = await readBody(request, signupSchema);
  if (response) return response;

  const userId = await createUser(getDb(), data);
  if (!userId) return errorResponse(409, "An account with this email already exists.");
  return sessionResponse(userId, 201);
}
