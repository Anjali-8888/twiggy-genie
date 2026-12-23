import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { userFromToken } from "./auth";
import { SESSION_COOKIE } from "./http";

/** For pages: the logged-in user, or null. */
export async function getCurrentUser() {
  return userFromToken(getDb(), (await cookies()).get(SESSION_COOKIE)?.value, "session");
}

/** For private pages: sends visitors who are not logged in to /login. */
export async function requireUser() {
  return (await getCurrentUser()) ?? redirect("/login");
}
