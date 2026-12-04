# Phase 3E storefront completion report

**4 December 2026, Nepal time. Ready for final product-owner approval.** The local production build verified the complete fixture-backed storefront. The homepage, 14 dedicated categories, results tracks, 59 canonical identities and 11 destination routes retain their established public journeys. The implemented polish addresses misleading media, discovery depth, offer clarity and review hierarchy without changing the approved architecture. [Audit](61_FINAL_STOREFRONT_AUDIT.md) · [Implementation](62_FINAL_STOREFRONT_IMPLEMENTATION.md) · [QA](63_FINAL_STOREFRONT_QA.md)

## Category coverage

All rows verify landing and results HTTP 200, canonical listing links and the example review. Positions are CSS px from the opening viewport top edge for the first catalogue card and its first price, shown as card / price. The desktop and phone profiles are 1440 × 900 and 390 × 844 touch. [Route inventory](../../references/recovery/final-storefront/after/route-checks.json) · [All viewports](../../references/recovery/final-storefront/after/measurements.json)

| Category | Landing and results | Canonical and pricing checks | Desktop first card / price | Phone first card / price |
| --- | --- | ---: | ---: | ---: |
| Tours & Experiences | Verified | 5 | 889 / 1156 → 761 / 1028 | 784 / 1005 → 672 / 893 |
| Attraction Tickets | Verified | 4 | 753 / 993 | 559 / 782 |
| Hotels & Stays | Verified | 5 | 853 / 1142 | 780 / 1041 |
| Transport | Verified | 4 | 863 / 1130 | 798 / 1034 |
| Self-drive Cars | Verified | 4 | 704 / 971 | 739 / 959 |
| Bus Rentals | Verified | 4 | 863 / 1130 | 858 / 1094 |
| Club Tickets | Verified | 4 | 686 / 953 | 711 / 964 |
| Mela Tickets | Verified | 4 | 686 / 971 | 711 / 964 |
| Event Tickets | Verified | 4 | 686 / 991 | 711 / 964 |
| Swimming Pools | Verified | 4 | 686 / 953 | 613 / 833 |
| Spa & Wellness | Verified | 4 | 686 / 953 | 711 / 931 |
| Adventure | Verified | 4 | 889 / 1156 → 761 / 1028 | 784 / 1005 → 672 / 893 |
| Wildlife | Verified | 5 | 889 / 1156 → 761 / 1028 | 784 / 1020 → 672 / 908 |
| Bike & Scooter Rentals | Verified | 4 | 704 / 971 | 751 / 971 |

The 70 matched category result comparisons kept their first-card positions. Landing rows retain a place-first or route-first order where the discovery serves a distinct trip-planning need. The first card and price can sit below the opening fold on landings with a full service search or destination rail. The results route stays directly reachable from search and the featured rail.

## Canonical listing results

Each row returned HTTP 200, advertised the query-free path as canonical and carried `noindex, follow`. An outdated slug returned HTTP 308 to that product. The same valid fixture selection produced the displayed desktop and review amounts below. The unit basis and multiplier are recorded in the price audit. The unknown listing ID returned HTTP 404. [Raw route checks](../../references/recovery/final-storefront/after/route-checks.json) · [Raw price checks](../../references/recovery/final-storefront/pricing-audit.json)

| Canonical listing | HTTP | Canonical and noindex | Stale slug | Matched example total |
| --- | ---: | --- | ---: | ---: |
| `/listings/demo-tour-002/boudhanath-heritage-walk` | 200 | Verified | 308 | NPR 4,400 |
| `/listings/demo-tour-003/phewa-lakeside-walk` | 200 | Verified | 308 | NPR 3,600 |
| `/listings/demo-tour-001/bhaktapur-old-town-walk` | 200 | Verified | 308 | NPR 4,200 |
| `/listings/demo-tour-004/bandipur-village-visit` | 200 | Verified | 308 | NPR 4,800 |
| `/listings/demo-tour-005/bhaktapur-heritage-day-trip` | 200 | Verified | 308 | NPR 7,800 |
| `/listings/demo-attraction-001/bhaktapur-heritage-square-pass` | 200 | Verified | 308 | NPR 1,700 |
| `/listings/demo-attraction-002/kathmandu-museum-entry` | 200 | Verified | 308 | NPR 1,300 |
| `/listings/demo-attraction-003/pokhara-lakeside-garden-pass` | 200 | Verified | 308 | NPR 900 |
| `/listings/demo-attraction-004/bandipur-hillside-viewpoint-entry` | 200 | Verified | 308 | NPR 1,000 |
| `/listings/demo-stay-001/pokhara-lakeside-stay` | 200 | Verified | 308 | NPR 10,800 |
| `/listings/demo-stay-002/bandipur-heritage-stay` | 200 | Verified | 308 | NPR 9,200 |
| `/listings/demo-stay-003/ghandruk-guesthouse-stay` | 200 | Verified | 308 | NPR 6,400 |
| `/listings/demo-stay-004/bhaktapur-courtyard-stay` | 200 | Verified | 308 | NPR 9,600 |
| `/listings/demo-stay-005/pokhara-family-stay` | 200 | Verified | 308 | NPR 14,400 |
| `/listings/demo-transport-001/kathmandu-airport-sedan` | 200 | Verified | 308 | NPR 1,800 |
| `/listings/demo-transport-002/kathmandu-airport-van` | 200 | Verified | 308 | NPR 3,200 |
| `/listings/demo-transport-003/kathmandu-bhaktapur-sedan` | 200 | Verified | 308 | NPR 2,700 |
| `/listings/demo-transport-004/kathmandu-pokhara-private-van` | 200 | Verified | 308 | NPR 16,800 |
| `/listings/demo-car-001/kathmandu-compact-automatic` | 200 | Verified | 308 | NPR 9,600 |
| `/listings/demo-car-002/kathmandu-manual-suv` | 200 | Verified | 308 | NPR 15,800 |
| `/listings/demo-car-003/pokhara-compact-manual` | 200 | Verified | 308 | NPR 8,800 |
| `/listings/demo-car-004/bhaktapur-automatic-suv` | 200 | Verified | 308 | NPR 15,200 |
| `/listings/demo-charter-001/kathmandu-pokhara-coach` | 200 | Verified | 308 | NPR 49,000 |
| `/listings/demo-charter-002/kathmandu-pokhara-minibus` | 200 | Verified | 308 | NPR 33,500 |
| `/listings/demo-charter-003/kathmandu-chitwan-coach` | 200 | Verified | 308 | NPR 52,000 |
| `/listings/demo-charter-004/kathmandu-valley-minibus` | 200 | Verified | 308 | NPR 15,800 |
| `/listings/demo-club-001/thamel-dj-night` | 200 | Verified | 308 | NPR 3,200 |
| `/listings/demo-club-002/thamel-live-set` | 200 | Verified | 308 | NPR 2,400 |
| `/listings/demo-club-003/lakeside-rooftop-session` | 200 | Verified | 308 | NPR 2,000 |
| `/listings/demo-club-004/lakeside-late-club-entry` | 200 | Verified | 308 | NPR 3,800 |
| `/listings/demo-mela-001/kathmandu-makers-mela` | 200 | Verified | 308 | NPR 1,600 |
| `/listings/demo-mela-002/pokhara-food-mela` | 200 | Verified | 308 | NPR 1,000 |
| `/listings/demo-mela-003/bhaktapur-cultural-fair` | 200 | Verified | 308 | NPR 1,200 |
| `/listings/demo-mela-004/bandipur-community-mela` | 200 | Verified | 308 | NPR 1,400 |
| `/listings/demo-event-001/kathmandu-concert-evening` | 200 | Verified | 308 | NPR 3,000 |
| `/listings/demo-event-002/bhaktapur-courtyard-performance` | 200 | Verified | 308 | NPR 2,200 |
| `/listings/demo-event-003/kathmandu-arts-exhibition` | 200 | Verified | 308 | NPR 1,100 |
| `/listings/demo-event-004/pokhara-local-sports-session` | 200 | Verified | 308 | NPR 1,800 |
| `/listings/pool-pokhara-hotel/pokhara-hotel-pool-day-pass` | 200 | Verified | 308 | NPR 2,400 |
| `/listings/pool-kathmandu-courtyard/kathmandu-courtyard-swim` | 200 | Verified | 308 | NPR 1,900 |
| `/listings/pool-kathmandu-family/kathmandu-family-swim-session` | 200 | Verified | 308 | NPR 1,700 |
| `/listings/pool-pokhara-laps/pokhara-indoor-lap-swim` | 200 | Verified | 308 | NPR 1,300 |
| `/listings/wellness-kathmandu-massage/kathmandu-relaxation-massage` | 200 | Verified | 308 | NPR 6,400 |
| `/listings/wellness-pokhara-yoga/pokhara-lakeside-yoga` | 200 | Verified | 308 | NPR 2,400 |
| `/listings/wellness-pokhara-ritual/pokhara-spa-ritual` | 200 | Verified | 308 | NPR 9,800 |
| `/listings/wellness-bhaktapur-meditation/bhaktapur-guided-meditation` | 200 | Verified | 308 | NPR 1,800 |
| `/listings/demo-adventure-001/poon-hill-sunrise-trek` | 200 | Verified | 308 | NPR 36,800 |
| `/listings/demo-adventure-002/ghandruk-foothills-hike` | 200 | Verified | 308 | NPR 10,400 |
| `/listings/demo-adventure-003/phewa-lake-paddle` | 200 | Verified | 308 | NPR 6,400 |
| `/listings/demo-adventure-004/bhaktapur-countryside-ride` | 200 | Verified | 308 | NPR 9,200 |
| `/listings/demo-wildlife-001/chitwan-wildlife-outing` | 200 | Verified | 308 | NPR 8,400 |
| `/listings/demo-wildlife-002/bardiya-forest-safari` | 200 | Verified | 308 | NPR 15,200 |
| `/listings/demo-wildlife-003/koshi-tappu-birdwatching` | 200 | Verified | 308 | NPR 7,200 |
| `/listings/demo-wildlife-004/rapti-river-canoe-outing` | 200 | Verified | 308 | NPR 5,600 |
| `/listings/demo-wildlife-005/bardiya-riverside-nature-walk` | 200 | Verified | 308 | NPR 7,600 |
| `/listings/demo-bike-001/pokhara-automatic-scooter` | 200 | Verified | 308 | NPR 2,800 |
| `/listings/demo-bike-002/kathmandu-manual-motorcycle` | 200 | Verified | 308 | NPR 5,700 |
| `/listings/demo-bike-003/kathmandu-city-scooter` | 200 | Verified | 308 | NPR 3,200 |
| `/listings/demo-bike-004/bhaktapur-manual-motorcycle` | 200 | Verified | 308 | NPR 4,900 |

## Destination coverage

All 11 destination routes returned HTTP 200 with a region, hero imagery, local search and canonical matching products. Product counts reflect the displayed fixture inventory for that destination, including supported directed services.

| Destination | Region shown | Canonical products | Route |
| --- | --- | ---: | --- |
| Pokhara | Gandaki, Nepal | 16 | [Verified opening](../../references/recovery/final-storefront/after/destination-pokhara-390x844.jpg) |
| Kathmandu | Kathmandu Valley, Nepal | 20 | [Verified opening](../../references/recovery/final-storefront/after/destination-kathmandu-390x844.jpg) |
| Chitwan | Bagmati, Nepal | 3 | [Verified opening](../../references/recovery/final-storefront/after/destination-chitwan-390x844.jpg) |
| Bhaktapur | Kathmandu Valley, Nepal | 12 | [Verified opening](../../references/recovery/final-storefront/after/destination-bhaktapur-390x844.jpg) |
| Bandipur | Gandaki, Nepal | 4 | [Verified opening](../../references/recovery/final-storefront/after/destination-bandipur-390x844.jpg) |
| Annapurna | Gandaki, Nepal | 1 | [Verified opening](../../references/recovery/final-storefront/after/destination-annapurna-390x844.jpg) |
| Ghandruk | Gandaki, Nepal | 2 | [Verified opening](../../references/recovery/final-storefront/after/destination-ghandruk-390x844.jpg) |
| Bardiya National Park | Lumbini Province, Nepal | 2 | [Verified opening](../../references/recovery/final-storefront/after/destination-bardiya-390x844.jpg) |
| Koshi Tappu | Koshi Province, Nepal | 1 | [Verified opening](../../references/recovery/final-storefront/after/destination-koshi-tappu-390x844.jpg) |
| Thamel | Kathmandu Valley, Nepal | 2 | [Verified opening](../../references/recovery/final-storefront/after/destination-thamel-390x844.jpg) |
| Lakeside | Gandaki, Nepal | 4 | [Verified opening](../../references/recovery/final-storefront/after/destination-lakeside-390x844.jpg) |

## Changes accepted for review

- Adventure, Wildlife, Pools and Wellness move the desktop detail title and primary action up 71 px with a shallower single-photo frame. Both pilots retain their opening gallery geometry. [Detail comparisons](../../references/recovery/final-storefront/comparisons/)
- Tours, Adventure and Wildlife show their first inventory immediately after destination discovery. Short destination collections use compact rows. The phase retains every category-specific control, established result sizing and existing canonical and preview links. [Discovery comparison](../../references/recovery/final-storefront/comparisons/experience-discovery.webp)
- Outlined offer selection, readable date ranges, contextual action labels and the prominent review total make prices and next steps easier to read. The review uses neutral dimming and restores focus through Escape and the return action. [Stay review comparison](../../references/recovery/final-storefront/comparisons/stay-review-390.webp)
- Vehicle images use whole-silhouette framing. Sedans use a neutral fallback pending the correct class photo. The wellness landing now shows Nepal group yoga. The garden example uses a credited area panorama and the wellness detail captions identify their illustrations. [Media register](../../references/recovery/final-storefront/media-register.csv)

## Regression and remaining dependencies

- Lint, typecheck and the Webpack production build passed. All 61 unit and 146 Chromium tests passed. Both wellness regressions passed ten isolated repetitions. The 64 targeted axe WCAG 2.0/2.1 A and AA scans reported zero violations. The opening sweep measured zero document overflow in 356 states. [QA and regression logs](63_FINAL_STOREFRONT_QA.md)
- In fourteen local lab samples, opening LCP was 44–116 ms and unexpected shift stayed below 0.002. The homepage used one hero image preload and the warm-cache sample produced no repeated identical image request. Physical devices, other browser engines and real-user performance remain open. Turbopack's earlier local worker-port limitation stays separate from the Webpack result. [Loading measurements](../../references/recovery/final-storefront/performance.json) · [Environment baseline](20_TICKET_FAMILY_QA.md)
- Remaining media needs include verified museum, attraction and event venues, itinerary photography, actual rooms and properties, vehicle exteriors and cabins, and pool and treatment facilities. The archive lacks dedicated reference states for event, room/rate, rental packages, pools and treatments. Captures for these roles are local adaptations. [Media requirements](10_IMAGE_REQUIREMENTS.md) · [Remaining gaps](52_REMAINING_STOREFRONT_GAPS.md)
- Production commerce depends on supplier-owned media, availability, prices and terms, transactional reservations, payments and fulfilment. Phase 4 starts with accounts, organizations, private requests and access controls. Bus Rentals already carries validated context into Travel Bidding and can seed the future authenticated draft. [Booking handoff](17_BOOKING_HANDOFF_CONTRACT.md) · [Phase 4 readiness](65_PHASE_4_TRAVEL_BIDDING_READINESS.md)
