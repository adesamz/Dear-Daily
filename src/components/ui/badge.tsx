import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva("inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold", {
  variants: {
    tone: {
      neutral: "bg-plum/8 text-plum",
      berry: "bg-blush text-berry-700",
      sage: "bg-sage-100 text-[var(--color-success)]",
      pistachio: "bg-pistachio text-plum",
      warning: "bg-[#fdf1d8] text-[var(--color-warning)]",
      danger: "bg-[#fde8e6] text-[var(--color-danger)]",
      plum: "bg-plum text-white",
    },
  },
  defaultVariants: { tone: "neutral" },
});

export function Badge({ className, tone, ...props }: React.ComponentProps<"span"> & VariantProps<typeof badgeVariants>) {
  return <span className={cn(badgeVariants({ tone }), className)} {...props} />;
}
