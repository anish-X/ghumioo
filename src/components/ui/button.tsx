import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"
import { Slot } from "radix-ui"

const buttonVariants = cva(
  "group/button control-transition focus-ring inline-flex shrink-0 items-center justify-center gap-2 rounded-lg border border-transparent text-(length:--text-body) leading-(--text-body--line-height) font-semibold whitespace-nowrap select-none disabled:cursor-not-allowed disabled:border-transparent disabled:bg-disabled disabled:text-disabled-foreground disabled:no-underline [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*=size-])]:size-4",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:bg-primary-hover active:bg-primary-pressed aria-expanded:bg-primary-hover",
        outline:
          "border-input bg-background text-foreground hover:bg-accent active:bg-accent-pressed aria-expanded:bg-accent",
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-secondary-hover active:bg-secondary-pressed aria-expanded:bg-secondary-hover",
        ghost:
          "text-foreground hover:bg-accent active:bg-accent-pressed aria-expanded:bg-accent",
        destructive:
          "bg-destructive-surface text-destructive hover:bg-destructive-hover active:bg-destructive-pressed",
        link: "text-link underline-offset-4 hover:underline active:underline",
      },
      size: {
        default:
          "h-control px-5",
        xs: "h-dense px-3 text-(length:--text-meta) leading-(--text-meta--line-height)",
        sm: "h-dense px-4 text-(length:--text-label) leading-(--text-label--line-height)",
        lg: "h-search px-6",
        icon: "size-control",
        "icon-xs":
          "size-dense",
        "icon-sm":
          "size-touch",
        "icon-lg": "size-search",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  asChild = false,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean
  }) {
  const Comp = asChild ? Slot.Root : "button"

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
