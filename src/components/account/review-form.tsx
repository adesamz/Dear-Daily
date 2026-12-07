"use client";

import { useState } from "react";
import { Star } from "lucide-react";
import { submitReviewAction } from "@/app/actions/account";
import { ActionForm } from "@/components/common/form-state";
import { SubmitButton } from "@/components/common/submit-button";
import { cn } from "@/lib/utils";

export function ReviewForm({ productId, productName }: { productId: string; productName: string }) {
  const [open, setOpen] = useState(false);
  const [rating, setRating] = useState(0);
  if (!open) return <button type="button" onClick={() => setOpen(true)} className="mt-2 text-sm font-semibold text-berry-700 hover:underline">Review this product</button>;
  return (
    <ActionForm action={submitReviewAction} className="mt-3 space-y-3 rounded-2xl bg-cream p-4">
      <input type="hidden" name="product_id" value={productId} />
      <input type="hidden" name="rating" value={rating} />
      <fieldset>
        <legend className="label">Your rating for {productName}</legend>
        <div className="flex gap-1">
          {[1, 2, 3, 4, 5].map((n) => (
            <button key={n} type="button" aria-label={`${n} star${n > 1 ? "s" : ""}`} aria-pressed={rating === n} onClick={() => setRating(n)}>
              <Star className={cn("size-6", n <= rating ? "fill-berry text-berry" : "text-border-strong")} />
            </button>
          ))}
        </div>
      </fieldset>
      <input name="title" placeholder="Headline (optional)" maxLength={140} className="field" aria-label="Review headline" />
      <textarea name="body" placeholder="What did you think?" maxLength={4000} rows={3} className="field" aria-label="Review" />
      <SubmitButton size="sm" disabled={!rating} pendingLabel="Sending…">Submit review</SubmitButton>
    </ActionForm>
  );
}
