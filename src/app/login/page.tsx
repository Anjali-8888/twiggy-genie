import Link from "next/link";
import { redirect } from "next/navigation";
import { AccountForm } from "@/components/account-form";
import { getCurrentUser } from "@/server/current-user";

export default async function LoginPage() {
  if (await getCurrentUser()) redirect("/profile");
  return (
    <main className="mx-auto w-full max-w-md px-4 py-12">
      <h1 className="mb-6 text-2xl font-semibold">Log in to Twiggy</h1>
      <AccountForm mode="login" />
      <p className="text-sm">New here? <Link href="/signup" className="underline">Create an account</Link></p>
    </main>
  );
}
