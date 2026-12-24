import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { type CurrentUser, issueToken, SESSION_SECONDS, userFromToken } from "./auth";
import { AppError } from "./errors";

export const SESSION_COOKIE = "session";

export const errorResponse = (status: number, error: string, fields?: Record<string, string[] | undefined>) =>
  NextResponse.json({ error, fields }, { status });

/** Checks the JSON body. Returns either the clean data or a ready 400 response. */
export async function readBody<T extends z.ZodType>(request: NextRequest, schema: T) {
  const body: unknown = await request.json().catch(() => null);
  const result = schema.safeParse(body);
  if (result.success) return { data: result.data };
  return { response: errorResponse(400, "Please check the form.", z.flattenError(result.error).fieldErrors) };
}

export const sessionUser = (request: NextRequest) =>
  userFromToken(getDb(), request.cookies.get(SESSION_COOKIE)?.value, "session");

export async function sessionResponse(userId: string, status = 200) {
  const response = NextResponse.json({ ok: true }, { status });
  response.cookies.set(SESSION_COOKIE, await issueToken(getDb(), userId, "session", SESSION_SECONDS), {
    httpOnly: true, // JavaScript in the page cannot read it
    sameSite: "lax", // not sent with POST requests from other websites
    secure: process.env.NODE_ENV === "production",
    maxAge: SESSION_SECONDS,
    path: "/",
  });
  return response;
}

/**
 * Wraps a private API route: checks the login, sends the result as JSON,
 * and turns broken rules (AppError) into clear error responses.
 */
export function withUser<Context>(
  handler: (request: NextRequest, user: CurrentUser, context: Context) => Promise<unknown>,
) {
  return async (request: NextRequest, context: Context) => {
    const user = await sessionUser(request);
    if (!user) return errorResponse(401, "Please log in.");
    try {
      const result = await handler(request, user, context);
      return result instanceof Response ? result : NextResponse.json(result);
    } catch (error) {
      if (!(error instanceof AppError)) throw error;
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
    }
  };
}
