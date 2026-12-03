"use client";

import { useState } from "react";
import { Check, ChevronDown, Info, LoaderCircle, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import {
  Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter,
  DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup,
  DropdownMenuRadioItem, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverDescription, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

const buttonExamples = [
  ["default", "Primary"],
  ["secondary", "Secondary"],
  ["outline", "Outline"],
  ["ghost", "Ghost"],
  ["destructive", "Destructive"],
] as const;

export function ControlExamples() {
  const [selection, setSelection] = useState("");

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="space-y-5 rounded-xl border p-4 sm:p-6">
        <h3 className="text-card-title font-title">Button variants</h3>
        <div className="flex flex-wrap gap-3">
          {buttonExamples.map(([variant, label]) => (
            <Button key={variant} type="button" variant={variant} onClick={() => setSelection(label)}>
              {label}
            </Button>
          ))}
          <Button asChild variant="link"><a href="#tokens">View tokens</a></Button>
        </div>
        <p role="status" className="min-h-5 text-label text-muted-foreground">
          {selection && <span className="inline-flex items-center gap-2"><Check className="size-4 text-success" aria-hidden />{selection} activated</span>}
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" variant="outline" size="sm" onClick={() => setSelection("Compact")}>Compact</Button>
          <Button type="button" variant="outline" size="lg" onClick={() => setSelection("Large")}>Large</Button>
          <Button type="button" disabled>Disabled</Button>
          <Button type="button" disabled aria-busy="true">
            <LoaderCircle className="motion-safe:animate-spin" aria-hidden />
            Loading…
          </Button>
        </div>
      </div>
      <div className="space-y-5 rounded-xl border p-4 sm:p-6">
        <h3 className="text-card-title font-title">Fields and validation</h3>
        <div className="grid gap-2">
          <label htmlFor="preview-destination" className="field-label">Destination</label>
          <form
            role="search"
            aria-label="Preview destination search"
            className="flex flex-wrap items-center gap-2 sm:flex-nowrap"
            onSubmit={(event) => {
              event.preventDefault();
              const destination = new FormData(event.currentTarget).get("destination");
              if (typeof destination === "string" && destination.trim()) {
                setSelection(`Search preview for ${destination.trim()}`);
              }
            }}
          >
            <Input id="preview-destination" density="search" name="destination" placeholder="Try Pokhara" required className="flex-1" />
            <Button type="submit"><Search aria-hidden /> Search</Button>
          </form>
        </div>
        <div className="grid gap-2">
          <label htmlFor="preview-email" className="field-label">Email address</label>
          <Input id="preview-email" type="email" defaultValue="traveller@" aria-invalid="true" aria-describedby="preview-email-error" />
          <p id="preview-email-error" className="field-error">Enter a complete email address.</p>
        </div>
        <div className="grid gap-2">
          <label htmlFor="preview-disabled" className="field-label">Booking reference</label>
          <Input id="preview-disabled" defaultValue="Assigned after booking" disabled />
        </div>
      </div>
    </div>
  );
}

export function OverlayExamples() {
  const [sort, setSort] = useState("Recommended");
  const [date, setDate] = useState<Date>();

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="min-w-0 space-y-6 rounded-xl border p-4 sm:p-6">
        <h3 className="text-card-title font-title">Menus and overlays</h3>
        <div className="flex flex-wrap items-center gap-3">
          <Dialog>
            <DialogTrigger asChild><Button variant="outline">Open dialog</Button></DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Booking details</DialogTitle>
                <DialogDescription>Review the meeting point and cancellation terms before booking.</DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <DialogClose asChild><Button variant="outline">Done</Button></DialogClose>
              </DialogFooter>
            </DialogContent>
          </Dialog>
          <Sheet>
            <SheetTrigger asChild><Button variant="outline">Open sheet</Button></SheetTrigger>
            <SheetContent side="right">
              <SheetHeader>
                <SheetTitle>Travel preferences</SheetTitle>
                <SheetDescription>Choose the group size for this preview.</SheetDescription>
              </SheetHeader>
              <div className="space-y-2 px-5 sm:px-6">
                <label id="preview-group-label" className="field-label">Group size</label>
                <Select defaultValue="two">
                  <SelectTrigger aria-labelledby="preview-group-label" className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent position="popper">
                    <SelectItem value="one">One traveller</SelectItem>
                    <SelectItem value="two">Two travellers</SelectItem>
                    <SelectItem value="four">Four travellers</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <SheetFooter><SheetClose asChild><Button>Done</Button></SheetClose></SheetFooter>
            </SheetContent>
          </Sheet>
          <Popover>
            <PopoverTrigger asChild><Button variant="outline">Open popover</Button></PopoverTrigger>
            <PopoverContent aria-label="Price details" align="start">
              <PopoverTitle>Price details</PopoverTitle>
              <PopoverDescription>State the currency and price unit alongside the amount.</PopoverDescription>
            </PopoverContent>
          </Popover>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline"><span>Sort</span><ChevronDown aria-hidden /></Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              <DropdownMenuRadioGroup aria-label="Sort by" value={sort} onValueChange={setSort}>
                <DropdownMenuRadioItem value="Recommended">Recommended</DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="Lowest price">Lowest price</DropdownMenuRadioItem>
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
          <TooltipProvider delayDuration={200}>
            <Tooltip>
              <TooltipTrigger asChild><Button size="icon-sm" variant="ghost" aria-label="Pricing help"><Info aria-hidden /></Button></TooltipTrigger>
              <TooltipContent>Prices are shown in NPR.</TooltipContent>
            </Tooltip>
          </TooltipProvider>
        </div>
        <div className="grid gap-2">
          <label id="preview-category-label" className="field-label">Category</label>
          <Select defaultValue="stays">
            <SelectTrigger aria-labelledby="preview-category-label" className="w-full"><SelectValue /></SelectTrigger>
            <SelectContent position="popper">
              <SelectItem value="stays">Hotels &amp; Stays</SelectItem>
              <SelectItem value="tours">Tours &amp; Experiences</SelectItem>
              <SelectItem value="transport">Transport</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <Tabs defaultValue="details">
          <TabsList variant="line" aria-label="Listing information">
            <TabsTrigger value="details">Details</TabsTrigger>
            <TabsTrigger value="policy">Policies</TabsTrigger>
          </TabsList>
          <TabsContent value="details" className="text-muted-foreground">Show the itinerary, inclusions and meeting point.</TabsContent>
          <TabsContent value="policy" className="text-muted-foreground">Show the cancellation window and refund terms.</TabsContent>
        </Tabs>
      </div>
      <div className="min-w-0 space-y-4 rounded-xl border p-3 sm:p-6">
        <h3 className="text-card-title font-title">Calendar</h3>
        <Calendar mode="single" selected={date} onSelect={setDate} className="mx-auto p-0" />
        <p className="field-description" role="status">
          {date ? date.toLocaleDateString("en-GB", { dateStyle: "long" }) : "Select a travel date."}
        </p>
      </div>
      <div className="space-y-3 rounded-xl border p-4 sm:p-6">
        <h3 className="text-card-title font-title">Loading skeleton</h3>
        <div aria-hidden="true" className="space-y-3">
          <Skeleton className="h-5 w-1/2" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-2/3" />
        </div>
      </div>
    </div>
  );
}
