# Phase 5C proposed UX, routes and components

[Open the responsive wireframe board](125_PHASE_5C_WIREFRAMES.html). The board contains static, illustrative screens with dummy data. The screen pairs below use 1440 × 900 and 390 × 844 CSS viewports.

| Wireframe | Desktop | Phone |
| --- | --- | --- |
| Selected offers and partial budget | [Compare](phase-5c0-wireframes/traveller-comparison-desktop.png) | [Compare](phase-5c0-wireframes/traveller-comparison-mobile.png) |
| Opening notice and first message | [Start](phase-5c0-wireframes/traveller-start-desktop.png) | [Start](phase-5c0-wireframes/traveller-start-mobile.png) |
| Traveller thread | [Conversation](phase-5c0-wireframes/traveller-thread-desktop.png) | [Conversation](phase-5c0-wireframes/traveller-thread-mobile.png) |
| Structured proposal | [Counteroffer](phase-5c0-wireframes/traveller-counteroffer-desktop.png) | [Counteroffer](phase-5c0-wireframes/traveller-counteroffer-mobile.png) |
| Authorized supplier inbox | [Inbox](phase-5c0-wireframes/supplier-inbox-desktop.png) | [Inbox](phase-5c0-wireframes/supplier-inbox-mobile.png) |
| Supplier response | [Conversation](phase-5c0-wireframes/supplier-conversation-desktop.png) | [Conversation](phase-5c0-wireframes/supplier-conversation-mobile.png) |
| Supplier reconfirmation | [Reconfirm](phase-5c0-wireframes/supplier-reconfirm-desktop.png) | [Reconfirm](phase-5c0-wireframes/supplier-reconfirm-mobile.png) |
| Final quotation review | [Acceptance](phase-5c0-wireframes/traveller-acceptance-desktop.png) | [Acceptance](phase-5c0-wireframes/traveller-acceptance-mobile.png) |
| Restricted report review | [Operations](phase-5c0-wireframes/operations-report-desktop.png) | [Operations](phase-5c0-wireframes/operations-report-mobile.png) |

## Screen flows

| Role and surface | Desktop | Phone |
| --- | --- | --- |
| Traveller request and comparison | Existing request header and reference, visible trip budget and estimated selection total, selected state per service, open conversation link beside an eligible offer. | Request status and estimate before the stacked offers. Selection state leads each row. Current price and availability precede the two distinct actions. |
| Start negotiation | Shared confirmation dialog beside the chosen quotation. Scope names supplier and service, conveys team access and shows the first message field after the notice. Reopen an existing thread directly. | In-flow review or full-width bounded dialog. Focus starts at the heading or safe action. Keep the first message visible when the keyboard opens. |
| Traveller conversation | Compact trip and supplier header, message stream in document order, adjacent current quotation summary with version, validity and next action. Show older messages only on request. | Service and supplier summary, proposal or availability banner, timeline, labelled composer. Keep explicit back links and place commercial actions outside the message form. |
| Traveller counteroffer, revised quotation review | Compare current price and scope with structured edits or a published revision. Keep read-only quantity, per-unit basis and deadline visible while reviewing. | Display a field-by-field “Current” and “Proposed” pair and a prominent total. Pinning controls must not overlap the keyboard or the focused input. |
| Traveller final review and future acceptance | Current version, exact dates, supplier attestation, terms and price. One distinct confirmation after a concise statement of effect. Expired or changed terms return to review. | Stack confirmation prerequisites and exact total above the action. A concise final prompt states the effect and expiry. Success stays under Travel Bidding. |
| Supplier opportunity and quotation management | Keep the existing opportunity and quotation views. Add an authorized conversation link and inbox entry. Mark needs-reply status without revealing other suppliers, the customer’s selection or trip budget. | Supplier workspace disclosure and a single list of authorized threads. Place service, deadline and unread status ahead of the open action. |
| Supplier conversation, response and reconfirmation | Thread plus adjacent counteroffer review. Actions for decline, agree and publish, or review a different offer. Availability reconfirmation is a separate exact version review. Future acceptance appears as lifecycle status. | Show a prominent response summary above the timeline and use dedicated narrow review panels for multi-step actions. Keep the destructive and regular actions distinct. |
| Operations reports and moderation | Assigned case list with reason, status and timing. Open one report and show only permitted target evidence if authorized. Link existing grant revocation as a separately authorized action. | List with filters followed by a dedicated case view. Avoid multi-column evidence, global search and full-thread preview. |

Use the Ghumioo logo, Geist and Devanagari fallback, white background, navy reading text, muted supporting text, accessible deep-orange primary action and a restrained orange selected border and surface. Keep one primary action per task. Use line separators and readable document flow. Earlier Phase 5B.4 screenshots are the same-role local baseline. These wireframes show provisional placement and information hierarchy. [Design system](../DESIGN_SYSTEM.md) · [Component inventory](../COMPONENT_INVENTORY.md) · [Observed evidence](122_PHASE_5C_ARCHITECTURE.md#public-research-and-ghumioo-adaptations)

## State and copy decisions

| State | Treatment |
| --- | --- |
| Selected quotation | Use a labelled check indication, visible boundary and selected surface. Keep keyboard focus distinct from selection. “Selected privately” is clearer than a generic selected badge. |
| Partial estimate | Put “Estimated selected total” and “Trip budget” together above the list. If a service is missing, show the count and names, and label budget difference “Remaining before unselected services.” Use “All requested services selected” for full coverage. An estimate remains provisional. |
| Dates and availability | “Dates stated by supplier” for a current dated quote. “Needs date reconfirmation” for conditional scope. Show the service window or duration and the next available action. Explicitly state check-in and checkout, pickup and return, or session as appropriate. |
| Pending, sent, empty, unread or failed | Plain loading text and state announcement. Mark saved delivery after commit. Empty states point to the eligible quotation entry. Use inline error and retry that preserves the unsent draft for the current view, and focus to the relevant field on validation failure. |
| Revised, expired, withdrawn or revoked | Show “Review updated quotation” if a current replacement can be disclosed. Otherwise show “Quotation no longer available,” with a safe action such as returning to the request. Explain exact expiry only when the viewer still has authority to see it. Clear inaccessible price, body and counts. |
| Proposal agreed | “Supplier published an updated offer.” Show the review link for the exact eligible version. Keep “Accept offer” for the future explicit traveller step. |
| Formal acceptance | “Offer accepted for next step.” Show the deadline while authorized and say “Availability may change until a booking is confirmed.” Provide a separate cancel control with confirmation. |

Future UI checks include keyboard order and focus return, announcement of optimistic failures and live invalidation, long English and Nepali messages, captions and labels, touch targets, 320 px reflow, virtual keyboard clearance, text zoom, reduced motion and logical document order. Scroll to the first unread or newest item only on explicit navigation. Keep the sender and timestamp readable to assistive technology. Screen readers and physical devices require separate coverage beyond wireframe rendering.

## Proposed routes

Use existing private cache, frame, referrer and no-index protections, safe sign-in return allowlists and server-side action guards. All actions that change state use POST. A URL identifies scope to validate, independent of authorization to that scope. These additions are proposals and do not create routes in this phase. [Current route inventory](../ROUTE_MAP.md)

| Phase | Entry | Purpose and rights |
| --- | --- | --- |
| 5C.1 | Existing `/account/travel-requests/[id]` and `/account/travel-requests/[id]/quotations[/[offerId]/[version]]` | Traveller’s per-request inbox entries and open-thread action on an eligible quotation. Supplier sees no private selections. |
| 5C.1 | `/account/travel-requests/[id]/negotiations/[conversationId]` | Traveller-owned thread, read state, reporting and end action. |
| 5C.1 | `/supplier/[orgId]/negotiations` and `/supplier/[orgId]/negotiations/[conversationId]` | One inbox per workspace and its live authorized conversations. Existing supplier opportunity and quote views provide links. |
| 5C.1 | `/operations/foundation/negotiation-reports` and `/operations/foundation/negotiation-reports/[caseId]` | Proposed local limited moderation queue and assigned case view. Existing permission alone cannot read evidence. |
| 5C.2 | Traveller thread `/counteroffer` subroute using the authorized current version | Composer and review. Proposal ID stays scoped to thread. Decision uses a typed action and returns to the thread. |
| 5C.2 | Existing supplier quotation route and supplier thread | Review counteroffer, decline, agree and publish, or send an alternative through the existing quote composer. |
| 5C.3 | `/account/travel-requests/[id]/quotations/[offerId]/[version]/acceptance` | Final review, reconfirmation request, confirmation and status under separately approved gate. |
| 5C.3 | Existing supplier thread and quote management | An exact-version reconfirmation action and authorized acceptance status. |

## Proposed component inventory

| Component or assembly | Reuse | New responsibility |
| --- | --- | --- |
| Request and comparison composition | AccountPanel, RequestSummary, SelectionSummary, QuotationComparisonLine, opportunity validity time | Distinct private preference style, budget completeness, current offer action and safe unavailable state. |
| Conversation start and end | Shared Dialog and safe initial focus pattern, MutationForm, Button | Scope notice check, first-message POST, end or permission withdrawal with explanatory copy. |
| Thread layout and supplier inbox | Account and workspace shells, authorized list pagination patterns, empty/error primitives | Thread context header, keyset timeline, per-user unread, persisted send state, pagination and report action. |
| Counteroffer and revision review | Existing QuotationTotals, category fields, staged review, price and availability validators | Safe field diffs, immutable base and candidate, proposal outcomes and exact version link. |
| Reconfirmation and acceptance | Existing review composition, gated MutationForm and dialog, exact-date/range controls | Reconfirm an immutable version with dated evidence, review token and time-valid explicit acceptance and cancellation. |
| Reports and assigned case | Existing operations layout and status labels | Bounded report form, metadata list, evidence reveal audit and precise suppression controls. |

The wireframes illustrate all future phases at their decision points. The [roadmap](126_PHASE_5C_ROADMAP_AND_TESTS.md) limits each implementation milestone to its own surfaces and tests.
