# Phase 5B.1 matching contract

| Stage | Requirement |
|---|---|
| Candidate | An approved application revision includes the requested canonical category. The approval event identifies the reviewed revision. |
| Eligible supplier | The candidate is active, verified and commercially eligible. Exactly one operating profile for the category covers every requested canonical destination. |
| Authorized opportunity | One current submitted revision is open, the owner has given current policy consent, the line fits the allowlist and a platform administrator issues the exact organization and line grant. Supplier access also requires an active, verified owner or admin membership. |
| Confirmed availability | A separate future decision based on actual service, dates, quantity and inventory or supplier confirmation. |

Candidate order is organization display name and ID. The operator can open each requested category and scan a paginated candidate list. The grant service recalculates eligibility inside the write transaction. Organization-level commercial eligibility and verification use their existing independent decisions.

An explicitly listed service destination takes precedence over trip-level geography. Every explicit location must be a catalogue ID, and the approved category profile must cover all of them. With no explicit service destination, the primary catalogue destination is used only when there are no additional trip destinations or divergent itinerary stops. Mobility additionally requires the same canonical start and primary destination for that fallback. Explicit mobility places describe geographic coverage and carry no route-direction or inventory assurance. Parent/child geography, supplier free text, additional areas described for review, and legacy business-wide declarations do not establish matching coverage. Manually provisioned organizations without an approved category are outside the candidate set.

| Reason code | Meaning |
|---|---|
| `category_outside_approved_scope` | The approved revision lacks the requested category. |
| `organization_inactive` | The supplier organization is suspended. |
| `verification_required` | The supplier needs verified status. |
| `commercial_eligibility_required` | A separate commercial decision is missing. |
| `structured_coverage_required` | Approved, category-specific catalogue coverage is absent or ambiguous. |
| `request_geography_unresolved` | The line lacks an unambiguous canonical service area. |
| `destination_outside_coverage` | At least one requested canonical location is outside the approved profile. |
| `projection_unavailable` | The line cannot be represented by the current projection. |
| `request_unavailable` | The revision is closed, replaced or outside the request window. |
| `consent_required` | Current owner consent for the exact revision and policy is absent. |

The first seven codes describe matching. The last three describe conditions for preview and issuance. The criteria apply equally to optional and required service lines and do not assess whether a supplier could serve the requested quantity. Subtype, directed routes, wider regional coverage, shared scope remediation, capacity verification and agency permissions require separate decisions.
