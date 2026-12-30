import type { Dispatch } from "react";
import { useId } from "react";

import { validateUrl } from "../fashion-types";

export function BrandDetailsQuestion({
  brandName,
  websiteUrl,
  onBrandNameChange,
  onWebsiteUrlChange,
  disabled = false,
  attempted = false,
}: {
  brandName: string;
  websiteUrl: string;
  onBrandNameChange: Dispatch<string>;
  onWebsiteUrlChange: Dispatch<string>;
  disabled?: boolean;
  attempted?: boolean;
}) {
  return (
    <div className="grid gap-5">
      <div>
        <h1 tabIndex={-1} className="text-2xl font-semibold">
          Tell us about your Brand
        </h1>
        <p className="mt-2 text-sm text-[var(--muted-foreground)]">
          Brand name is required. Website is optional.
        </p>
      </div>
      <div className="grid gap-4">
        <BrandNameField
          brandName={brandName}
          onBrandNameChange={onBrandNameChange}
          attempted={attempted}
          disabled={disabled}
        />
        <WebsiteField
          websiteUrl={websiteUrl}
          onWebsiteUrlChange={onWebsiteUrlChange}
          attempted={attempted}
          disabled={disabled}
        />
      </div>
    </div>
  );
}

function BrandNameField({
  brandName,
  onBrandNameChange,
  disabled,
  attempted,
}: {
  brandName: string;
  onBrandNameChange: Dispatch<string>;
  disabled: boolean;
  attempted: boolean;
}) {
  const nameId = useId();
  const nameError = attempted && !brandName.trim();
  return (
    <div className="grid gap-1.5">
      <label htmlFor={nameId} className="text-sm font-medium">
        Brand name
      </label>
      <input
        id={nameId}
        name="brandName"
        required
        aria-invalid={nameError || undefined}
        aria-describedby={nameError ? `${nameId}-error` : undefined}
        value={brandName}
        disabled={disabled}
        onChange={(event) => {
          onBrandNameChange(event.target.value);
        }}
        autoComplete="organization"
        placeholder="Maison Noir"
        className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-[1rem] sm:text-sm"
      />
      {nameError && (
        <p
          id={`${nameId}-error`}
          role="alert"
          className="text-xs text-[var(--destructive)]"
        >
          Enter a brand name.
        </p>
      )}
    </div>
  );
}

function WebsiteField({
  websiteUrl,
  onWebsiteUrlChange,
  disabled,
  attempted,
}: {
  websiteUrl: string;
  onWebsiteUrlChange: Dispatch<string>;
  disabled: boolean;
  attempted: boolean;
}) {
  const urlId = useId();
  const validationError = validateUrl(websiteUrl);
  const urlError = attempted ? validationError : undefined;
  const host =
    websiteUrl.trim() && !validationError ? new URL(websiteUrl).hostname : "";

  return (
    <div className="grid gap-1.5">
      <label htmlFor={urlId} className="text-sm font-medium">
        Website{" "}
        <span className="font-normal text-[var(--muted-foreground)]">
          (optional)
        </span>
      </label>
      <input
        id={urlId}
        name="websiteUrl"
        value={websiteUrl}
        disabled={disabled}
        onChange={(event) => {
          onWebsiteUrlChange(event.target.value);
        }}
        inputMode="url"
        autoComplete="url"
        placeholder="https://maisonnoir.com"
        aria-invalid={urlError ? true : undefined}
        aria-describedby={urlError ? `${urlId}-error` : undefined}
        className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-[1rem] sm:text-sm"
      />
      {urlError ? (
        <p
          id={`${urlId}-error`}
          role="alert"
          className="text-xs text-[var(--destructive)]"
        >
          {urlError}
        </p>
      ) : null}
      {!urlError && host ? (
        <p className="text-xs text-[var(--muted-foreground)]">
          Website hint: {host} (unverified).
        </p>
      ) : null}
    </div>
  );
}
