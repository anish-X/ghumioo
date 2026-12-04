# Tours, Adventure and Wildlife implementation

All three categories use the existing App Router category entries, shared experience discovery UI and canonical listing route. The five Tours & Experiences records keep their original IDs and URLs. The Adventure and Wildlife records now open dedicated details.

| Category | Stable ID | Canonical slug |
| --- | --- | --- |
| Tours & Experiences | `demo-tour-001` | `bhaktapur-old-town-walk` |
| Tours & Experiences | `demo-tour-002` | `boudhanath-heritage-walk` |
| Tours & Experiences | `demo-tour-003` | `phewa-lakeside-walk` |
| Tours & Experiences | `demo-tour-004` | `bandipur-village-visit` |
| Tours & Experiences | `demo-tour-005` | `bhaktapur-heritage-day-trip` |
| Adventure | `demo-adventure-001` | `poon-hill-sunrise-trek` |
| Adventure | `demo-adventure-002` | `ghandruk-foothills-hike` |
| Adventure | `demo-adventure-003` | `phewa-lake-paddle` |
| Adventure | `demo-adventure-004` | `bhaktapur-countryside-ride` |
| Wildlife | `demo-wildlife-001` | `chitwan-wildlife-outing` |
| Wildlife | `demo-wildlife-002` | `bardiya-forest-safari` |
| Wildlife | `demo-wildlife-003` | `koshi-tappu-birdwatching` |
| Wildlife | `demo-wildlife-004` | `rapti-river-canoe-outing` |
| Wildlife | `demo-wildlife-005` | `bardiya-riverside-nature-walk` |

| Area | What shipped |
| --- | --- |
| Discovery | Scope-specific image heroes and search, catalogue-backed type links, compact experience cards and canonical destination tiles. Tours feature original heritage, scenic and village itineraries plus a day-trip collection. Adventure offers trekking, day hikes, paddling and cycling. Wildlife covers jeep outings, birdwatching, nature walks and canoeing. |
| Results | A compact search editor and preference summary, desktop facets, touch filter sheet, count, sorting, active chips and clear actions. Tours filter by type, duration and guide language. Adventure shows difficulty and measured fixture durations. Wildlife shows session descriptions and duration. Search checks group capacity. Unsupported choices clear or produce a descriptive empty state. |
| Navigation | Existing home and destination links, category cards, global suggestions, submitted search and related records resolve through the server catalogue. Explicit preview links and legacy inline preview URLs still work. Results carry valid dates and combined party size into canonical detail links. |
| Detail and review | One experience detail and planner use the shared heading, gallery, breadcrumbs, dialog and price display. Product sections reflect supplied stops, approximate meeting locations, inclusions, exclusions or activity terms. A sticky desktop planner and touch bottom action reach the same selection. The review validates the preferred date and package capacity and presents a per-guest estimate. |
| Photography | Existing rights-cleared assets illustrate the destinations and activities. Pottery Square distinguishes the old-town card and the Phewa walking gallery uses a credited higher viewpoint. Bardiya still shares a habitat photograph across two fixtures. Subject-specific route, activity, guide and equipment photos are recorded in the image requirements. |

Availability remains unconfirmed throughout the journey. The fixture catalogue supplies one package per product and a single per-person rate. Private or shared departures, pickup selection, participant-category rates and other price bases require explicit supplier data. The trek includes an overview and route highlights. It lacks daily stages and confirmed inclusions. The fixture library does not support a multi-day Tours collection, rafting, climbing or paragliding.

[Architecture](21_EXPERIENCE_FAMILY_ARCHITECTURE.md) · [QA](23_EXPERIENCE_FAMILY_QA.md) · [Image requirements](10_IMAGE_REQUIREMENTS.md) · [Booking handoff](17_BOOKING_HANDOFF_CONTRACT.md)
