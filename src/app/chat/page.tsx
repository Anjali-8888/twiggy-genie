import Link from "next/link";
import { Chat } from "@/components/chat";
import { LogoutButton } from "@/components/logout-button";
import { requireUser } from "@/server/current-user";

export default async function ChatPage() {
  await requireUser();
  return (
    <main className="mx-auto flex h-dvh w-full max-w-5xl flex-col px-4 py-4">
      <header className="mb-4 flex items-baseline gap-4">
        <h1 className="mr-auto text-xl font-semibold">Twiggy Genie</h1>
        <Link href="/profile" className="text-sm underline">Profile</Link>
        <LogoutButton />
      </header>
      <Chat />
    </main>
  );
}
