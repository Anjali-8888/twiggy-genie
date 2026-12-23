import { eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { POST as login } from "@/app/api/auth/login/route";
import { POST as logout } from "@/app/api/auth/logout/route";
import { POST as signup } from "@/app/api/auth/signup/route";
import { GET as getProfile, PUT as putProfile } from "@/app/api/profile/route";
import { tokens, users } from "@/db/schema";
import { loadDishes } from "@/db/seed";
import { ALLERGENS } from "@/lib/constants";
import { issueToken, userFromToken } from "@/server/auth";
import { createTestDb } from "./helpers";

let ctx: Awaited<ReturnType<typeof createTestDb>>;
vi.mock("@/db", () => ({ getDb: () => ctx.db }));

beforeAll(async () => {
  ctx = await createTestDb();
});
afterAll(() => ctx.close());

const profile = { city: "Pune", address: "12 MG Road", diet: "veg", allergens: ["peanut"], budget: 400 };
const account = (email: string) => ({ ...profile, email, password: "correct-horse" });

function request(method: string, body?: unknown, session?: string) {
  return new NextRequest("http://localhost/api", {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
    headers: session ? { cookie: `session=${session}` } : {},
  });
}

async function signUpAs(email: string) {
  const response = await signup(request("POST", account(email)));
  expect(response.status).toBe(201);
  return response.cookies.get("session")!;
}

describe("sign up", () => {
  it("logs the user in with a cookie that page scripts cannot read", async () => {
    const cookie = await signUpAs("new@example.com");
    expect(cookie).toMatchObject({ httpOnly: true, sameSite: "lax" });
    const me = await getProfile(request("GET", undefined, cookie.value));
    expect(await me.json()).toMatchObject({ ...profile, email: "new@example.com" });
  });

  it("stores neither the password nor the token as plain text", async () => {
    const cookie = await signUpAs("secret@example.com");
    const [user] = await ctx.db.select().from(users).where(eq(users.email, "secret@example.com"));
    expect(user.passwordHash).not.toContain("correct-horse");
    const saved = await ctx.db.select().from(tokens).where(eq(tokens.userId, user.id));
    expect(saved).toHaveLength(1);
    expect(saved[0].tokenHash).not.toBe(cookie.value);
  });

  it("rejects an email that is already used, ignoring capital letters", async () => {
    await signUpAs("taken@example.com");
    expect((await signup(request("POST", account("TAKEN@example.com")))).status).toBe(409);
  });

  it("explains which fields are wrong", async () => {
    const response = await signup(request("POST", { ...account("bad"), password: "short", diet: "keto", budget: -5 }));
    expect(response.status).toBe(400);
    expect(Object.keys((await response.json()).fields).sort()).toEqual(["budget", "diet", "email", "password"]);
  });

  it("rejects a body that is not JSON", async () => {
    const broken = new NextRequest("http://localhost/api", { method: "POST", body: "{oops" });
    expect((await signup(broken)).status).toBe(400);
  });
});

describe("log in and out", () => {
  it("accepts the right password", async () => {
    await signUpAs("login@example.com");
    const response = await login(request("POST", { email: "Login@example.com", password: "correct-horse" }));
    expect(response.status).toBe(200);
    expect(response.cookies.get("session")?.value).toBeTruthy();
  });

  it("gives the same answer for a wrong password and an unknown email", async () => {
    await signUpAs("same@example.com");
    const wrong = await login(request("POST", { email: "same@example.com", password: "wrong-password" }));
    const unknown = await login(request("POST", { email: "nobody@example.com", password: "wrong-password" }));
    expect([wrong.status, unknown.status]).toEqual([401, 401]);
    expect(await wrong.json()).toEqual(await unknown.json());
  });

  it("makes the token useless after logging out", async () => {
    const { value } = await signUpAs("bye@example.com");
    await logout(request("POST", undefined, value));
    expect((await getProfile(request("GET", undefined, value))).status).toBe(401);
  });
});

describe("tokens", () => {
  it("rejects missing, made-up, expired and wrong-kind tokens", async () => {
    const { value } = await signUpAs("tokens@example.com");
    const user = await userFromToken(ctx.db, value, "session");
    const expired = await issueToken(ctx.db, user!.id, "session", -1);

    expect(await userFromToken(ctx.db, undefined, "session")).toBeNull();
    expect(await userFromToken(ctx.db, "made-up", "session")).toBeNull();
    expect(await userFromToken(ctx.db, expired, "session")).toBeNull();
    expect(await userFromToken(ctx.db, value, "mcp")).toBeNull();
  });
});

describe("profile", () => {
  it("needs a login", async () => {
    expect((await getProfile(request("GET"))).status).toBe(401);
    expect((await putProfile(request("PUT", profile))).status).toBe(401);
  });

  it("changes only the logged-in user, even if the body names someone else", async () => {
    const alice = (await signUpAs("alice@example.com")).value;
    const bob = (await signUpAs("bob@example.com")).value;
    const bobId = (await userFromToken(ctx.db, bob, "session"))!.id;

    const change = { ...profile, city: "Delhi", diet: "jain", allergens: ["soy", "soy"], id: bobId };
    expect((await putProfile(request("PUT", change, alice))).status).toBe(200);

    expect(await userFromToken(ctx.db, alice, "session")).toMatchObject({
      city: "Delhi",
      diet: "jain",
      allergens: ["soy"],
      lat: 28.6139,
    });
    expect(await userFromToken(ctx.db, bob, "session")).toMatchObject({ city: "Pune", diet: "veg" });
  });

  it("never returns the password hash", async () => {
    const { value } = await signUpAs("nohash@example.com");
    const body = await (await getProfile(request("GET", undefined, value))).json();
    expect(body).not.toHaveProperty("passwordHash");
  });
});

it("knows every allergen used in the dataset", () => {
  const used = new Set(loadDishes().flatMap((dish) => dish.allergens));
  expect([...used].sort()).toEqual([...ALLERGENS].sort());
});
