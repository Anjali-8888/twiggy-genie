"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, type ReactNode, useState } from "react";
import { ALLERGENS, CITIES, DIETS } from "@/lib/constants";

type Mode = "signup" | "login" | "profile";
type Profile = { city: string; address: string; diet: string; allergens: string[]; budget: number | null };

const MODES = {
  signup: { url: "/api/auth/signup", method: "POST", button: "Create account" },
  login: { url: "/api/auth/login", method: "POST", button: "Log in" },
  profile: { url: "/api/profile", method: "PUT", button: "Save profile" },
};

const DIET_LABELS: Record<string, string> = {
  veg: "Vegetarian",
  jain: "Jain",
  eggetarian: "Eggetarian",
  nonveg: "Non-vegetarian",
};

const inputStyle = "w-full rounded-lg border border-zinc-300 bg-transparent px-3 py-2 dark:border-zinc-700";

export function AccountForm({ mode, profile }: { mode: Mode; profile?: Profile }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [fields, setFields] = useState<Record<string, string[]>>({});
  const { url, method, button } = MODES[mode];

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const body: Record<string, unknown> = Object.fromEntries(form);
    if (mode !== "login") {
      body.allergens = form.getAll("allergens");
      body.budget = Number(form.get("budget"));
    }

    setBusy(true);
    setMessage("");
    setFields({});
    try {
      const response = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const result = await response.json();
      if (!response.ok) {
        setMessage(result.error);
        setFields(result.fields ?? {});
      } else if (mode === "profile") {
        setMessage("Saved.");
      } else {
        router.push("/profile");
        router.refresh();
      }
    } catch {
      setMessage("Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      {mode !== "profile" && (
        <>
          <Field label="Email" errors={fields.email}>
            <input name="email" type="email" required autoComplete="email" className={inputStyle} />
          </Field>
          <Field label="Password" errors={fields.password}>
            <input
              name="password"
              type="password"
              required
              minLength={mode === "signup" ? 8 : undefined}
              autoComplete={mode === "signup" ? "new-password" : "current-password"}
              className={inputStyle}
            />
          </Field>
        </>
      )}

      {mode !== "login" && (
        <>
          <Field label="City" errors={fields.city}>
            <select name="city" required defaultValue={profile?.city ?? ""} className={inputStyle}>
              <option value="" disabled>Choose a city</option>
              {CITIES.map((city) => <option key={city}>{city}</option>)}
            </select>
          </Field>
          <Field label="Delivery address" errors={fields.address}>
            <input name="address" required minLength={5} defaultValue={profile?.address} className={inputStyle} />
          </Field>
          <Field label="Diet" errors={fields.diet}>
            <select name="diet" required defaultValue={profile?.diet ?? ""} className={inputStyle}>
              <option value="" disabled>Choose a diet</option>
              {DIETS.map((diet) => <option key={diet} value={diet}>{DIET_LABELS[diet]}</option>)}
            </select>
          </Field>
          <fieldset>
            <legend className="mb-1 text-sm font-medium">Allergies</legend>
            <div className="flex flex-wrap gap-x-4 gap-y-2">
              {ALLERGENS.map((allergen) => (
                <label key={allergen} className="flex items-center gap-1.5 text-sm capitalize">
                  <input
                    type="checkbox"
                    name="allergens"
                    value={allergen}
                    defaultChecked={profile?.allergens.includes(allergen)}
                  />
                  {allergen.replace("_", " ")}
                </label>
              ))}
            </div>
          </fieldset>
          <Field label="Default budget per order (₹)" errors={fields.budget}>
            <input
              name="budget"
              type="number"
              required
              min={50}
              step={1}
              defaultValue={profile?.budget ?? 500}
              className={inputStyle}
            />
          </Field>
        </>
      )}

      <button disabled={busy} className="rounded-lg bg-orange-700 px-4 py-2 font-medium text-white disabled:opacity-60">
        {busy ? "Please wait…" : button}
      </button>
      <p role="status" className="min-h-5 text-sm">{message}</p>
    </form>
  );
}

function Field({ label, errors, children }: { label: string; errors?: string[]; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1 text-sm font-medium">
      {label}
      {children}
      {errors?.map((error) => <span key={error} className="font-normal text-red-700 dark:text-red-400">{error}</span>)}
    </label>
  );
}
