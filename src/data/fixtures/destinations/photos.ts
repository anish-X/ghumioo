import type { CardMedia } from "@/components/marketplace/card-image";
import type { DestinationId } from "@/config/destinations";
import { experiencePhotoCredits, wildlifeMedia } from "../experiences/catalogue";
import { homepageMedia } from "../homepage/content";
import { thamelMedia, ticketPhotoCredits } from "../tickets/catalogue";

export const destinationPhotos = {
  pokhara: { media: homepageMedia.phewa, credit: "Phewa Lake" },
  kathmandu: { media: homepageMedia.kathmandu, credit: "Boudhanath" },
  chitwan: { media: homepageMedia.chitwan, credit: "Chitwan rhinoceros" },
  bhaktapur: { media: homepageMedia.bhaktapur, credit: "Bhaktapur Durbar Square" },
  bandipur: { media: homepageMedia.bandipur, credit: "Bandipur main street" },
  annapurna: { media: homepageMedia.poonHill, credit: "Sunrise from Poon Hill" },
  ghandruk: { media: homepageMedia.lodge, credit: "Ghandruk guesthouse" },
  bardiya: { media: wildlifeMedia.bardiya, credit: "Khaura River in Bardiya" },
  "koshi-tappu": { media: wildlifeMedia.koshiTappu, credit: "Little Watcher by the River" },
  thamel: { media: thamelMedia, credit: "Thamel at Night" },
  lakeside: { media: homepageMedia.phewa, credit: "Phewa Lake" },
} satisfies Record<DestinationId, { media: CardMedia; credit: string }>;

export function getDestinationPhotoCredits(ids: readonly DestinationId[]) {
  const titles = new Set<string>(ids.map((id) => destinationPhotos[id].credit));
  const byTitle = new Map([...experiencePhotoCredits, ...ticketPhotoCredits].map((credit) => [credit.title, credit]));
  return Array.from(titles).flatMap((title) => {
    const credit = byTitle.get(title);
    return credit ? [credit] : [];
  });
}
