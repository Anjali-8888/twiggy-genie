import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt } from "drizzle-orm";
import type { Db } from "@/db";
import { tokens, users } from "@/db/schema";
import { CITY_CENTRES } from "@/lib/constants";
import type { EvalProfile, LoginInput, ProfileInput, SignupInput } from "@/lib/validation";
import { hashPassword, verifyPassword } from "./password";

type TokenKind = (typeof tokens.$inferSelect)["kind"];

export const SESSION_SECONDS = 7 * 24 * 60 * 60;
const MCP_TOKEN_SECONDS = 30 * 24 * 60 * 60;

// Everything about a user except the password hash, which never leaves this file.
const publicUser = {
  id: users.id,
  email: users.email,
  diet: users.diet,
  allergens: users.allergens,
  city: users.city,
  address: users.address,
  lat: users.lat,
  lng: users.lng,
  budget: users.budget,
};

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

/** The caller gets the real token once. The database keeps only its hash. */
export async function issueToken(db: Db, userId: string, kind: TokenKind, seconds: number) {
  const token = randomBytes(32).toString("base64url");
  await db.insert(tokens).values({
    tokenHash: hashToken(token),
    userId,
    kind,
    expiresAt: new Date(Date.now() + seconds * 1000),
  });
  return token;
}

/** Returns the token's owner, or null if it is unknown, expired or of another kind. */
export async function userFromToken(db: Db, token: string | undefined, kind: TokenKind) {
  if (!token) return null;
  const [user] = await db
    .select(publicUser)
    .from(tokens)
    .innerJoin(users, eq(users.id, tokens.userId))
    .where(and(eq(tokens.tokenHash, hashToken(token)), eq(tokens.kind, kind), gt(tokens.expiresAt, new Date())));
  return user ?? null;
}

export type CurrentUser = NonNullable<Awaited<ReturnType<typeof userFromToken>>>;

export async function revokeToken(db: Db, token: string) {
  await db.delete(tokens).where(eq(tokens.tokenHash, hashToken(token)));
}

/** Returns the new user's id, or null if the email is already used. */
export async function createUser(db: Db, { password, ...profile }: SignupInput) {
  const [user] = await db
    .insert(users)
    .values({ ...profile, ...CITY_CENTRES[profile.city], passwordHash: await hashPassword(password) })
    .onConflictDoNothing({ target: users.email })
    .returning({ id: users.id });
  return user?.id ?? null;
}

let dummyHash: Promise<string> | undefined;

/** Returns the user's id, or null if the email or password is wrong. */
export async function checkLogin(db: Db, { email, password }: LoginInput) {
  const [user] = await db
    .select({ id: users.id, passwordHash: users.passwordHash })
    .from(users)
    .where(eq(users.email, email));

  // Do the same slow work for unknown emails, so timing does not reveal who has an account.
  const stored = user?.passwordHash ?? (await (dummyHash ??= hashPassword("no such user")));
  const matches = await verifyPassword(password, stored);
  return matches && user?.passwordHash ? user.id : null;
}

export async function updateProfile(db: Db, userId: string, profile: ProfileInput) {
  const [user] = await db
    .update(users)
    .set({ ...profile, ...CITY_CENTRES[profile.city] })
    .where(eq(users.id, userId))
    .returning(publicUser);
  return user;
}

/** Gives the user a new MCP token. Any older one stops working. */
export async function replaceMcpToken(db: Db, userId: string) {
  await db.delete(tokens).where(and(eq(tokens.userId, userId), eq(tokens.kind, "mcp")));
  return issueToken(db, userId, "mcp", MCP_TOKEN_SECONDS);
}

/** A fresh user for automated tests. It has no email or password, so nobody can log in as it. */
export async function createEvalUser(db: Db, profile: EvalProfile) {
  const [user] = await db
    .insert(users)
    .values({ ...profile, ...CITY_CENTRES[profile.city], address: `Test address, ${profile.city}` })
    .returning({ id: users.id });
  return replaceMcpToken(db, user.id);
}
