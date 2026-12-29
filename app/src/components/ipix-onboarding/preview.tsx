import { useState } from "react";
import {
  type OnboardingBuildType,
  type OnboardingChannelId,
  type OnboardingGrowthPreference,
  validateUrl,
} from "@/components/ipix-onboarding/fashion-types";
import { BrandDetailsQuestion } from "@/components/ipix-onboarding/questions/brand-details-question";
import { BuildTypeQuestion } from "@/components/ipix-onboarding/questions/build-type-question";
import { ChannelsQuestion } from "@/components/ipix-onboarding/questions/channels-question";
import { GrowthPreferenceQuestion } from "@/components/ipix-onboarding/questions/growth-preference-question";
import { Button } from "@/components/ui/button";
import {
  BUILD_OPTIONS,
  CHANNEL_OPTIONS,
  GROWTH_OPTIONS,
} from "./onboarding-options";
export function Preview() {
  const [step, setStep] = useState(0);
  const [name, setName] = useState("");
  const [website, setWebsite] = useState("");
  const [instagram, setInstagram] = useState("");
  const [tiktok, setTiktok] = useState("");
  const [category, setCategory] = useState<OnboardingBuildType | null>(null);
  const [channels, setChannels] = useState<OnboardingChannelId[]>([]);
  const [identity, setIdentity] = useState("");
  const [goal, setGoal] = useState<OnboardingGrowthPreference | null>(null);
  const [approved, setApproved] = useState(false);
  return (
    <main className="min-h-dvh bg-sidebar text-foreground px-4 py-6 sm:px-8">
      <header className="mx-auto max-w-xl text-center">
        <p className="text-sm text-muted-foreground">
          Development preview — synthetic data only, no changes saved.
        </p>
        <p className="my-4 text-xl font-semibold">iPix</p>
        <progress
          aria-label="Onboarding progress"
          className="w-full"
          value={step + 1}
          max={6}
        />
        <p>{step + 1} / 6</p>
      </header>
      <section className="mx-auto my-8 grid min-w-0 wrap-anywhere max-w-lg gap-5 rounded-2xl border bg-card p-5 sm:p-8">
        {step === 0 && (
          <>
            <h1 className="text-3xl font-semibold">Welcome to iPix</h1>
            <p>Your AI operating system for fashion brands.</p>
            <div className="grid grid-cols-3 gap-2">
              {BUILD_OPTIONS.slice(0, 3).map(({ id, image }) => (
                <img
                  key={id}
                  src={image}
                  alt=""
                  className="aspect-[3/4] w-full rounded-lg object-cover"
                />
              ))}
            </div>
            <p>
              Understand your brand, plan campaigns and create photoshoots. You
              stay in control.
            </p>
          </>
        )}
        {step === 1 && (
          <>
            <BrandDetailsQuestion
              brandName={name}
              websiteUrl={website}
              onBrandNameChange={setName}
              onWebsiteUrlChange={setWebsite}
            />
            <label>
              Instagram
              <input
                className="block w-full rounded-md border p-2"
                value={instagram}
                onChange={(e) => setInstagram(e.target.value)}
              />
            </label>
            <label>
              TikTok
              <input
                className="block w-full rounded-md border p-2"
                value={tiktok}
                onChange={(e) => setTiktok(e.target.value)}
              />
            </label>
            <BuildTypeQuestion value={category} onChange={setCategory} />
          </>
        )}
        {step === 2 && (
          <ChannelsQuestion
            channels={channels}
            identity={identity}
            onIdentityChange={setIdentity}
            onToggle={(id) =>
              setChannels((old) =>
                old.includes(id) ? old.filter((x) => x !== id) : [...old, id],
              )
            }
          />
        )}
        {step === 3 && (
          <GrowthPreferenceQuestion value={goal} onChange={setGoal} />
        )}
        {step === 4 && (
          <>
            <h1 className="text-2xl font-semibold">Building your Brand DNA</h1>
            <p>
              Illustrative analysis stages only. No AI or website requests are
              made.
            </p>
            <ul className="grid gap-3">
              {[
                "Website research",
                "Social discovery",
                "Visual identity",
                "Recommendations",
              ].map((x) => (
                <li key={x}>{x} — not run</li>
              ))}
            </ul>
          </>
        )}
        {step === 5 && (
          <>
            <h1 className="text-2xl font-semibold">Review your Brand DNA</h1>
            <p>{name} — preview draft, not analyzed.</p>
            <p>
              Category:{" "}
              {BUILD_OPTIONS.find((option) => option.id === category)?.label ??
                "Not selected"}
            </p>
            <p>
              Goal:{" "}
              {GROWTH_OPTIONS.find((option) => option.id === goal)?.label ??
                "Not selected"}
            </p>
            <p>Website: {website || "Not provided"}</p>
            <p>
              Channels:{" "}
              {CHANNEL_OPTIONS.filter((option) => channels.includes(option.id))
                .map((option) => option.label)
                .join(", ") || "Not selected"}
            </p>
            <div className="grid gap-3 rounded-xl border p-4">
              <p className="font-semibold">Brand DNA assessment</p>
              {["Brand", "Visual", "Voice", "Commerce"].map((label) => (
                <div key={label} className="grid gap-1">
                  <div className="flex justify-between text-sm">
                    <span>{label}</span>
                    <span className="text-muted-foreground">Not assessed</span>
                  </div>
                  <div className="h-2 rounded-full bg-muted" />
                </div>
              ))}
            </div>
            <p className="text-sm text-muted-foreground">
              Scores unavailable until real analysis.
            </p>
            <Button onClick={() => setApproved(true)} disabled={approved}>
              {approved
                ? "Preview approval recorded locally"
                : "Simulate approval"}
            </Button>
          </>
        )}
        <div className="flex gap-2 pt-2">
          {step > 0 && (
            <Button
              variant="outline"
              onClick={() => {
                setStep((s) => s - 1);
                setApproved(false);
              }}
            >
              Back
            </Button>
          )}
          {step < 5 && (
            <Button
              className="flex-1 rounded-full min-h-11"
              disabled={step === 1 && (!name.trim() || !!validateUrl(website))}
              onClick={() => setStep((s) => s + 1)}
            >
              {step === 0 ? "Get started" : "Continue"}
            </Button>
          )}
        </div>
      </section>
    </main>
  );
}
