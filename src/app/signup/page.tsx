import Link from "next/link";
import { redirect } from "next/navigation";
import { AccountForm } from "@/components/account-form";
import { getCurrentUser } from "@/server/current-user";

export default async function SignupPage() {
  if (await getCurrentUser()) redirect("/profile");
  return (
    <main className="mx-auto w-full max-w-md px-4 py-12">
      <h1 className="mb-6 text-2xl font-semibold">Create your Twiggy account</h1>
      <AccountForm mode="signup" />
      <p className="text-sm">Already have an account? <Link href="/login" className="underline">Log in</Link></p>
    </main>
  );
}
