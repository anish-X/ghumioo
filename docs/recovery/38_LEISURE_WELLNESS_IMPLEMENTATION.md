# Swimming Pools and Spa & Wellness implementation

Both category landings lead with service photography, a keyword and destination search, and optional visit or session preferences. Pool shortcuts link to hotel pools, outdoor pools, family swims and lap swimming. Wellness shortcuts link to massage, spa rituals, yoga and meditation, with separate duration links. Both pages surface supported destinations and product cards that lead directly to details. [Landing and results](../../src/features/catalogue/leisure/pages.tsx)

Results preserve the search and filters in the URL. The edit sheet shows current criteria. The desktop sidebar and touch filter sheet share the same facets and the results show selected chips, a clear-all action, catalogue or lowest-party-total sort, and an empty state with recovery. Legacy `example=…#service-example` URLs still show eligible previews below the grid with a direct detail link. The homepage and shared header index, submitted global search, destination collections and related cards resolve the same product IDs. The homepage’s curated collections retain their current scope. [Search rules](../../src/features/catalogue/leisure/search.ts) · [Search index](../../src/server/marketplace/search-index.ts)

| Canonical listing ID | Area | Option and fixture windows | Unit price in NPR | Limit |
| --- | --- | --- | ---: | ---: |
| `pool-pokhara-hotel` | Lakeside, Pokhara | Hotel pool day pass, morning or afternoon | 1,200 adult / 700 child | 8 |
| `pool-kathmandu-courtyard` | Lazimpat, Kathmandu | Outdoor day pass, morning or afternoon | 950 adult | 4 |
| `pool-kathmandu-family` | Kathmandu Valley | Family timed entry, afternoon | 850 adult / 450 child | 6 |
| `pool-pokhara-laps` | Pokhara city | Indoor timed entry for one hour, morning | 650 adult | 2 |
| `wellness-kathmandu-massage` | Thamel, Kathmandu | Relaxation massage, 60 min, afternoon or evening | 3,200 per participant | 2 |
| `wellness-pokhara-yoga` | Begnas area, Pokhara | Guided yoga, 45 min, morning | 1,200 per participant | 8 |
| `wellness-pokhara-ritual` | Lakeside, Pokhara | Foot soak, body scrub and rest, 90 min, afternoon | 4,900 per participant | 2 |
| `wellness-bhaktapur-meditation` | Old town, Bhaktapur | Guided meditation, 30 min, morning or evening | 900 per participant | 6 |

The detail surfaces the area, existing photo and package terms. Its calendar, supported window, party and optional exact preference synchronize with the desktop summary, sticky action, review and valid URL state. For example, two adults and one child at the Pokhara hotel pool cost NPR 3,100, and two participants in the 90-minute spa ritual cost NPR 9,800. Both dialog reviews state that the supplier must confirm price and service. [Detail](../../src/features/listings/leisure-detail.tsx) · [Selection and review](../../src/features/listings/leisure-selection.tsx)

Exact venue identities, complete facilities and service restrictions, live availability, cancellation terms and confirmed booking remain supplier-backed work. The Bhaktapur example uses a labelled destination image because the supplied fixture has no verified session photograph. [Image requirements](10_IMAGE_REQUIREMENTS.md#swimming-pools-and-spa--wellness) · [Verification](39_LEISURE_WELLNESS_QA.md)
