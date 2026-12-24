import { getDb } from "@/db";
import { replaceMcpToken } from "@/server/auth";
import { withUser } from "@/server/http";

export const POST = withUser(async (_request, user) => ({ token: await replaceMcpToken(getDb(), user.id) }));
