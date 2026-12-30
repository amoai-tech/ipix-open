import type { Dispatch } from "react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  type OnboardingBuildType,
  type OnboardingChannelId,
  type OnboardingGrowthPreference,
  validateUrl,
} from "./fashion-types";
import {
  BUILD_OPTIONS,
  CHANNEL_OPTIONS,
  GROWTH_OPTIONS,
} from "./onboarding-options";
import { BrandDetailsQuestion } from "./questions/brand-details-question";
import { BuildTypeQuestion } from "./questions/build-type-question";
import { ChannelsQuestion } from "./questions/channels-question";
import { GrowthPreferenceQuestion } from "./questions/growth-preference-question";

function usePreviewDraft() {
  const [name, setName] = useState("");
  const [website, setWebsite] = useState("");
  const [instagram, setInstagram] = useState("");
  const [tiktok, setTiktok] = useState("");
  const [category, setCategory] = useState<OnboardingBuildType | null>(null);
  const [channels, setChannels] = useState<OnboardingChannelId[]>([]);
  const [identity, setIdentity] = useState("");
  const [goal, setGoal] = useState<OnboardingGrowthPreference | null>(null);
  return {
    name,
    setName,
    website,
    setWebsite,
    instagram,
    setInstagram,
    tiktok,
    setTiktok,
    category,
    setCategory,
    channels,
    setChannels,
    identity,
    setIdentity,
    goal,
    setGoal,
  };
}

export function Preview() {
  const [step, setStep] = useState(0);
  const draft = usePreviewDraft();
  const mainRef = useRef<HTMLElement>(null);
  const [attempted, setAttempted] = useState(false);
  const previousStep = useRef(step);
  useEffect(() => {
    if (previousStep.current === step) return;
    previousStep.current = step;
    mainRef.current?.querySelector<HTMLHeadingElement>("h1")?.focus();
  }, [step]);
  const [approved, setApproved] = useState(false);
  const back = () => {
    setAttempted(false);
    setStep((s) => s - 1);
    setApproved(false);
  };
  const next = () => {
    if (step === 1) {
      const invalid = !draft.name.trim()
        ? "brandName"
        : validateUrl(draft.website)
          ? "websiteUrl"
          : null;
      if (invalid) {
        setAttempted(true);
        mainRef.current
          ?.querySelector<HTMLInputElement>(`input[name="${invalid}"]`)
          ?.focus();
        return;
      }
    }
    setAttempted(false);
    setStep((s) => s + 1);
  };
  return (
    <main
      ref={mainRef}
      className="min-h-dvh bg-sidebar text-foreground px-4 py-6 sm:px-8"
    >
      <PreviewHeader step={step} />
      <section className="mx-auto my-8 grid min-w-0 wrap-anywhere max-w-lg gap-5 rounded-2xl border bg-card p-5 sm:p-8">
        {step === 0 && <WelcomeStep />}
        {step === 1 && <BrandStep {...draft} attempted={attempted} />}
        {step === 2 && (
          <ChannelsQuestion
            channels={draft.channels}
            identity={draft.identity}
            onIdentityChange={draft.setIdentity}
            onToggle={(id) => {
              draft.setChannels((old) =>
                old.includes(id) ? old.filter((x) => x !== id) : [...old, id],
              );
            }}
          />
        )}
        {step === 3 && (
          <GrowthPreferenceQuestion
            value={draft.goal}
            onChange={draft.setGoal}
          />
        )}
        {step === 4 && <AnalysisStep />}
        {step === 5 && (
          <ReviewStep
            {...draft}
            approved={approved}
            onApprove={() => {
              setApproved(true);
            }}
          />
        )}
        <PreviewNavigation step={step} onBack={back} onNext={next} />
      </section>
    </main>
  );
}

function WelcomeStep() {
  return (
    <>
      <h1 tabIndex={-1} className="text-3xl font-semibold">
        Welcome to iPix
      </h1>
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
        Understand your brand, plan campaigns and create photoshoots. You stay
        in control.
      </p>
    </>
  );
}
function AnalysisStep() {
  return (
    <>
      <h1 tabIndex={-1} className="text-2xl font-semibold">
        Building your Brand DNA
      </h1>
      <p>
        Illustrative analysis stages only. No AI or website requests are made.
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
  );
}
function ReviewStep({
  name,
  category,
  goal,
  website,
  channels,
  instagram,
  tiktok,
  identity,
  approved,
  onApprove,
}: {
  name: string;
  category: OnboardingBuildType | null;
  goal: OnboardingGrowthPreference | null;
  website: string;
  channels: OnboardingChannelId[];
  instagram: string;
  tiktok: string;
  identity: string;
  approved: boolean;
  onApprove: () => void;
}) {
  return (
    <>
      <h1 tabIndex={-1} className="text-2xl font-semibold">
        Review your Brand DNA
      </h1>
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
      <p>Instagram: {instagram || "Not provided"}</p>
      <p>TikTok: {tiktok || "Not provided"}</p>
      <p>Public handle or URL: {identity || "Not provided"}</p>
      <p>
        Channels:{" "}
        {CHANNEL_OPTIONS.filter((option) => channels.includes(option.id))
          .map((option) => option.label)
          .join(", ") || "Not selected"}
      </p>
      <AssessmentPlaceholder />
      <Button onClick={onApprove} disabled={approved}>
        {approved ? "Preview approval recorded locally" : "Simulate approval"}
      </Button>
    </>
  );
}

function PreviewHeader({ step }: { step: number }) {
  return (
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
  );
}
function BrandStep({
  attempted,
  name,
  website,
  instagram,
  tiktok,
  category,
  setName,
  setWebsite,
  setInstagram,
  setTiktok,
  setCategory,
}: {
  name: string;
  website: string;
  instagram: string;
  tiktok: string;
  category: OnboardingBuildType | null;
  setName: Dispatch<string>;
  setWebsite: Dispatch<string>;
  setInstagram: Dispatch<string>;
  setTiktok: Dispatch<string>;
  setCategory: Dispatch<OnboardingBuildType>;
  attempted: boolean;
}) {
  return (
    <>
      <BrandDetailsQuestion
        attempted={attempted}
        brandName={name}
        websiteUrl={website}
        onBrandNameChange={setName}
        onWebsiteUrlChange={setWebsite}
      />
      <label>
        Instagram
        <input
          className="block w-full rounded-md border p-2 text-[1rem] sm:text-sm"
          name="instagram"
          value={instagram}
          onChange={(e) => {
            setInstagram(e.target.value);
          }}
        />
      </label>
      <label>
        TikTok
        <input
          className="block w-full rounded-md border p-2 text-[1rem] sm:text-sm"
          name="tiktok"
          value={tiktok}
          onChange={(e) => {
            setTiktok(e.target.value);
          }}
        />
      </label>
      <BuildTypeQuestion value={category} onChange={setCategory} />
    </>
  );
}
function PreviewNavigation({
  step,
  onBack,
  onNext,
}: {
  step: number;
  onBack: () => void;
  onNext: () => void;
}) {
  return (
    <div className="flex gap-2 pt-2">
      {step > 0 && (
        <Button
          variant="outline"
          onClick={() => {
            onBack();
          }}
        >
          Back
        </Button>
      )}
      {step < 5 && (
        <Button
          className="flex-1 rounded-full min-h-11"
          onClick={() => {
            onNext();
          }}
        >
          {step === 0 ? "Get started" : "Continue"}
        </Button>
      )}
    </div>
  );
}

function AssessmentPlaceholder() {
  return (
    <>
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
    </>
  );
}
