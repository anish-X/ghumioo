# Phase 5B.3 isolated customer quotation comparison

This record describes the Phase 5B.3 release. Phase 5B.4 adds private selections and replacement revisions while retaining the comparison disclosure policy. [Current lifecycle contract](120_PHASE_5B4_DECISION_CONTRACT.md)

## Visibility policy

The comparison is enabled in the persistent loopback demo. The existing supplier fixture gate cannot enable the customer routes. Every read requires an active verified session and selects the request by its ID and customer. The request must be submitted, and offer disclosure requires a live supplier-sharing consent record granted by that owner for the exact current revision. The original matching consent remains the authority for sharing each line with eligible demo suppliers. The comparison adds no disclosure to suppliers and collects no new consent.

Within that scope, the read selects only the most recent immutable submitted version per quotation. A current version requires a matching unexpired and unrevoked opportunity, active eligible supplier, current category approval and structured geography, and an active verified submitter with current owner or admin membership. The current price and validity must satisfy the stored exact quantity and grant deadline. A superseded, withdrawn, expired or invalidated version is unavailable by direct URL. An unsubmitted revision draft leaves the previous effective version visible. The request page and comparison expose only the current offer count and the customer's matching state.

The projection contains an opaque quotation ID and effective version, the reviewed organization display name, validated category fields, supplier-stated dates or conditional availability, NPR price components, limited terms and the validity deadline. The reviewed display name must match the approved application snapshot and pass bounds and contact-pattern checks. Invalid supplier identities are withheld. Customer-facing terms, inclusions, exclusions, charge labels and availability conditions are restricted to exact approved demo phrases. The interface shows a privacy notice for withheld prose and a generic label for a withheld charge name. Prices remain intact. No draft data, contact fields, account or organization IDs, internal approval keys, commercial reviews or supplier matching reasons are selected into the customer result. Both routes inherit private no-store, no-referrer and frame denial headers. A customer can retain information already shown to them before their authorization closed.

## Traveller journey

From **My travel requests**, open a submitted request and select **Compare quotations**. The page groups current offers by exact requested service line, sorts within each group by total price, and shows a matching status when there are no current offers. **View quotation** opens the authorized version and shows structured service details, availability, permitted terms, exact Nepal-local validity and the full NPR price breakdown. Conditional availability requires reconfirmation. The account shell and Ghumioo typography are shared. A stacked layout at small viewports keeps price, validity and the detail link readable without horizontal scrolling.

No migration or new database grants are needed. The query reads existing consent, approval, grant and quotation tables through the restricted runtime role. Existing retention and immutable stored versions remain in place. Production comparison, acceptance and commercial workflows remain disabled.

## Regression coverage

The PostgreSQL integration suite exercises three independent hotel offers against the same request line and a separate transport offer, exact and flexible dates, private drafts, request ownership, direct version access, redacted supplier prose, supersession, withdrawal, revocation, expiry, downgrades, suspension, consent withdrawal and revision replacement. The server function tests explicitly mock the demo gate in the test process. Provider HTTP requests still exercise the actual closed gate. The persistent demo browser acceptance exercises the public entry points, independent signed-in sessions and the authorized end-to-end journey.
