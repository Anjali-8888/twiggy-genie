import { type NextRequest, NextResponse } from "next/server";
import { getDb } from "@/db";
import { profileSchema } from "@/lib/validation";
import { updateProfile } from "@/server/auth";
import { errorResponse, readBody, sessionUser } from "@/server/http";

export async function GET(request: NextRequest) {
  const user = await sessionUser(request);
  return user ? NextResponse.json(user) : errorResponse(401, "Please log in.");
}

export async function PUT(request: NextRequest) {
  const user = await sessionUser(request);
  if (!user) return errorResponse(401, "Please log in.");

  const { data, response } = await readBody(request, profileSchema);
  if (response) return response;

  // The id comes from the session, never from the request body.
  return NextResponse.json(await updateProfile(getDb(), user.id, data));
}
