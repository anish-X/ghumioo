import { headers } from "next/headers";
import { AccountPanel, accountRobots } from "@/components/accounts/account-layout";
import { TripReview } from "@/components/quotations/trip-review";
import { getDestination } from "@/config/destinations";
import { tripReviewPath } from "@/features/quotations/acceptance";
import { protectedPage } from "@/server/auth/protected-page";
import { readTripReview } from "@/server/quotations/acceptance";
import { tripCheckoutEntry } from "@/server/checkout/orders";

export const metadata = {title:"Review your trip · Ghumioo",robots:accountRobots};

export default async function ReviewTripPage({params}:PageProps<"/account/travel-requests/[id]/review">) {
  const {id}=await params;
  const incoming=await headers();
  const review=await protectedPage(readTripReview(incoming,id),tripReviewPath(id));
  const checkout=await protectedPage(tripCheckoutEntry(incoming,id,review.choices),tripReviewPath(id));
  const destination=review.destination && getDestination(review.destination);
  return <AccountPanel title="Review your trip" wide>
    <TripReview request={id} choices={review.choices} services={review.services} checkout={checkout} destination={destination ? destination.label : "Your custom trip"} />
  </AccountPanel>;
}
