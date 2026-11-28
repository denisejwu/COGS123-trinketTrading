"use client";

import { useFormStatus } from "react-dom";
import { buttonClasses, type ButtonVariant } from "./button";

/**
 * A submit button that disables itself and changes its text while the form
 * is being sent, so people don't double-submit.
 */
export function SubmitButton({
  children,
  pendingText = "Saving…",
  variant = "primary",
  className = "",
  disabled = false,
  title,
  "aria-label": ariaLabel,
  "aria-pressed": ariaPressed,
}: {
  children: React.ReactNode;
  pendingText?: string;
  variant?: ButtonVariant;
  className?: string;
  /** Extra reason to disable, e.g. while photos are still uploading. */
  disabled?: boolean;
  /** Tooltip, and labels for icon-only buttons. */
  title?: string;
  "aria-label"?: string;
  "aria-pressed"?: boolean;
}) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending || disabled}
      title={title}
      aria-label={ariaLabel}
      aria-pressed={ariaPressed}
      className={buttonClasses(variant, className)}
    >
      {pending ? pendingText : children}
    </button>
  );
}
