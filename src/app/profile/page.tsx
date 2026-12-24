import Link from "next/link";
import { AccountForm } from "@/components/account-form";
import { LogoutButton } from "@/components/logout-button";
import { McpToken } from "@/components/mcp-token";
import { requireUser } from "@/server/current-user";

export default async function ProfilePage() {
  const { email, city, address, diet, allergens, budget } = await requireUser();
  return (
    <main className="mx-auto w-full max-w-md px-4 py-12">
      <div className="mb-1 flex items-baseline justify-between">
        <h1 className="text-2xl font-semibold">Your profile</h1>
        <LogoutButton />
      </div>
      <p className="mb-6 text-sm">{email} · <Link href="/chat" className="underline">Back to chat</Link></p>
      <AccountForm mode="profile" profile={{ city, address, diet, allergens, budget }} />
      <McpToken />
    </main>
  );
}
