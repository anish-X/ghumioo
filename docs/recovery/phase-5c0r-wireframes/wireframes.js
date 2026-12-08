"use strict";

const screen = document.querySelector("#screen");
const picker = document.querySelector("#screen-picker");
const index = document.querySelector("#screen-index");
const wide = matchMedia("(min-width: 1024px)");
const roleNames = {
  customer: "Travel requests",
  supplier: "Supplier workspace",
  ops: "Travel operations",
};

const link = (label, target, primary = false) =>
  `<a class="button${primary ? " primary" : ""}" href="#${target}">${label}</a>`;
const actions = (...links) => `<div class="actions">${links.join("")}</div>`;
const section = (title, ...content) => `<section class="section"><h2>${title}</h2>${content.join("")}</section>`;
const surface = (title, ...content) => `<section class="surface section"><h2>${title}</h2>${content.join("")}</section>`;
const stack = (...content) => `<div class="stack">${content.join("")}</div>`;
const split = (first, second) => `<div class="split">${first}${second}</div>`;
const columns = (...content) => `<div class="columns">${content.join("")}</div>`;
const facts = (...pairs) => `<dl class="facts">${pairs.map(([label, value]) =>
  `<div><dt>${label}</dt><dd>${value}</dd></div>`).join("")}</dl>`;
const rows = (...items) => `<ul class="rows">${items.map(([label, text, to]) =>
  `<li><span class="row-label">${label}</span><span class="row-text">${text}</span>${to ? `<br><a href="#${to[1]}">${to[0]}</a>` : ""}</li>`).join("")}</ul>`;
const callout = (title, text, tone = "") =>
  `<div class="callout ${tone}"><strong>${title}</strong><p>${text}</p></div>`;
const field = (id, label, control, help = "") =>
  `<div class="field"><label for="${id}">${label}</label>${control}${help ? `<span class="fine" id="${id}-help">${help}</span>` : ""}</div>`;
const input = (id, label, value = "", attributes = "", help = "") =>
  field(id, label, `<input id="${id}" value="${value}" ${attributes} ${help ? `aria-describedby="${id}-help"` : ""}>`, help);
const select = (id, label, options, attributes = "") =>
  field(id, label, `<select id="${id}" ${attributes}>${options.map((option) => `<option>${option}</option>`).join("")}</select>`);
const textarea = (id, label, help) =>
  field(id, label, `<textarea id="${id}" aria-describedby="${id}-help" required></textarea>`, help);
const check = (id, label) => `<div class="check"><input type="checkbox" id="${id}" required><label for="${id}">${label}</label></div>`;
const form = (target, label, ...fields) => `<form class="form" data-preview-next="${target}">
  ${fields.join("")}${actions(`<button type="submit" class="button primary">${label}</button>`)}
</form>`;
const timeline = (...messages) => `<ol class="timeline">${messages.map(([sender, time, body]) =>
  `<li><strong>${sender}</strong><time>${time}</time><p>${body}</p></li>`).join("")}</ol>`;
const offer = (name, total, inclusions, availability, action) => `<article class="offer">
  <h2>${name}</h2><p class="price">${total}</p>
  ${facts(["Price basis", "2 nights · 1 room"], ["Supplier", "Verification recorded"])}
  <p>${inclusions}</p><p class="fine">${availability}</p>${actions(action)}
</article>`;

const stayScope = `${facts(["Location", "Pokhara · Lakeside area"], ["Service", "1 private room · 2 adults"], ["Dates", "12–14 February 2027"], ["Price basis", "NPR total for 2 nights"])}`;
const currentStay = `${stayScope}${facts(["Customer total", "NPR 17,500"], ["Includes", "Breakfast · private bathroom"], ["Excludes", "Transport · lunch and dinner"], ["Terms", "Check-in after 14:00 NPT"])}`;
const locked = callout("Identity details locked", "The selected parties can access approved fulfilment details once the matching deal is finalized and its required payment is verified.", "warning");
const sampleStay = rows(["Hotels & Stays", "Pokhara · 12–14 February · 2 adults · 1 room"], ["Transport", "Kathmandu to Pokhara · 12 February · 2 seats"]);
const customerThread = timeline(
  ["You", "9 February · 10:20 NPT", "Could you check whether breakfast can stay included at NPR 17,500?"],
  ["Ghumioo Travel Operations", "9 February · 10:38 NPT", "We’re checking the price and inclusions. We’ll send an updated offer for your review if the terms change."],
);
const supplierThread = timeline(
  ["Ghumioo Travel Operations", "9 February · 10:45 NPT", "Can you confirm an all-in price of NPR 17,500 for the two-night stay with breakfast and the same check-in terms?"],
  ["Your workspace", "9 February · 11:05 NPT", "Breakfast and the stated check-in terms can remain included. We’ll submit an updated bid."],
);

const pages = {
  "customer-start": {
    group: "Request", nav: "Starting location and stops", title: "Plan your custom trip",
    description: "Choose where your trip starts and where you need services.",
    body: split(
      surface("Trip locations", form("customer-submit", "Review trip requirements",
        input("origin", "Starting location", "Kathmandu", "required", "Use a city or public pickup area. Add private pickup instructions during fulfilment."),
        input("destination", "Destination", "Pokhara", "required", "Each service line can have its own location."))),
      surface("Your itinerary", rows(["Starting in Kathmandu", "First pickup area"], ["Visiting Pokhara", "Stay in the Lakeside area"]), actions(link("Add another stop", "customer-add-stop")))),
  },
  "customer-add-stop": {
    group: "Request", nav: "Add a destination", title: "Add a destination",
    description: "A service can take place at any stop in your itinerary.",
    body: surface("Additional stop", form("customer-submit", "Review trip requirements", input("extra-stop", "Additional destination", "", "required", "Choose a city or public service area."))),
  },
  "customer-submit": {
    group: "Request", nav: "Review and submit", title: "Review your travel request",
    description: "Two services for a February trip from Kathmandu to Pokhara.",
    body: split(
      stack(section("Requested services", sampleStay), section("Matching consent",
        form("customer-status", "Submit travel request", check("matching-consent", "I agree to share anonymized requirements with eligible suppliers.")))),
      surface("Private trip estimate", facts(["Planning budget", "NPR 36,000"], ["Visible to", "You and authorized Ghumioo staff"]), `<p class="fine">Suppliers receive the service requirements approved for matching.</p>`)),
  },
  "customer-status": {
    group: "Request", nav: "Matching and responses", title: "Trip request status",
    description: "Kathmandu to Pokhara · 12–14 February 2027",
    body: stack(
      callout("Stay offers available", "Two anonymous stay offers are ready. Transport is still open for bids.", "success"),
      section("By service", rows(["Hotels & Stays", "Pokhara · 2 offers ready", ["Compare stay offers", "customer-compare"]],
        ["Transport", "Kathmandu to Pokhara · waiting for responses"])),
      actions(link("Preview no-match state", "customer-no-match"))),
  },
  "customer-no-match": {
    group: "Request", nav: "No eligible match", title: "No eligible transport match",
    description: "Ghumioo found no eligible supplier in the approved match area for this service.",
    body: stack(callout("Travel Operations can review this service", "Your approved match area has stayed the same. You can ask Ghumioo for help or revise your travel request."),
      actions(link("Ask Ghumioo", "customer-messages", true), link("Review starting location", "customer-start"))),
  },
  "customer-compare": {
    group: "Offers", nav: "Anonymous comparison", title: "Compare stay offers",
    description: "Pokhara · 12–14 February 2027 · 1 room for 2 adults",
    body: stack(section("Current offers", columns(
      offer("Offer H7Q", "NPR 18,000 total", "Private room, private bathroom and breakfast for two.", "Dates available as quoted · review by 10 February, 18:00 NPT", link("View offer H7Q", "customer-detail", true)),
      offer("Offer P3M", "NPR 20,000 total", "Private room, private bathroom and breakfast for two. Late check-in is available.", "Dates available as quoted · review by 10 February, 15:00 NPT", link("View offer P3M", "customer-alt-detail")))),
      callout("Compare the service facts", "Offer references identify published offers for this request. Ghumioo coordinates questions about property and fulfilment details.")),
  },
  "customer-detail": {
    group: "Offers", nav: "Offer detail", title: "Review offer H7Q",
    description: "Hotels & Stays · Version 1 · Verified supplier",
    body: split(
      stack(section("Stay details", stayScope, rows(["Includes", "Private bathroom and breakfast for two"], ["Excludes", "Transport, lunch and dinner"], ["Check-in", "After 14:00 NPT"])),
        section("Compare or ask for a change", actions(link("Save as private preference", "customer-preference", true), link("Request a change", "customer-negotiate")))),
      surface("Offer total", `<p class="price">NPR 18,000</p>`, `<p>Available to review until 10 February, 18:00 NPT.</p>`, locked)),
  },
  "customer-alt-detail": {
    group: "Offers", nav: "Alternative offer detail", title: "Review offer P3M",
    description: "Hotels & Stays · Version 1 · Verified supplier",
    body: split(section("Stay details", stayScope, rows(["Includes", "Private bathroom, breakfast for two and late check-in"], ["Excludes", "Transport, lunch and dinner"])),
      surface("Offer total", `<p class="price">NPR 20,000</p>`, `<p>Available to review until 10 February, 15:00 NPT.</p>`, actions(link("Back to comparison", "customer-compare", true)))),
  },
  "customer-preference": {
    group: "Offers", nav: "Private preference", title: "Private preference saved",
    description: "You saved offer H7Q for your stay. You can compare and change this preference.",
    body: stack(callout("Visible to you", "This preference creates no obligation and shares nothing with suppliers.", "success"),
      section("Your current choices", rows(["Hotels & Stays", "Offer H7Q · NPR 18,000 · version 1"], ["Transport", "Waiting for offers"])),
      actions(link("Request a change", "customer-negotiate", true), link("Go to comparison", "customer-compare"))),
  },
  "customer-negotiate": {
    group: "Ghumioo coordination", nav: "Request a price or terms change", title: "Ask Ghumioo for a change",
    description: "Offer H7Q · Hotels & Stays · Version 1",
    body: split(surface("Your request to Ghumioo",
      form("customer-messages", "Send request to Ghumioo",
        select("change", "What would you like to change?", ["Price", "Included service", "Service timing", "Clarification"]),
        input("target-price", "Requested price in NPR", "17500", 'type="number" min="1" step="1"'),
        textarea("request-note", "What should stay the same?", "Describe the terms you need. Leave out contact details and private addresses."))),
      surface("What happens next", `<p>Travel Operations reviews your request and may contact the eligible supplier in a separate workspace.</p>`, `<p>The current offer stays subject to its published terms and expiry.</p>`)),
  },
  "customer-messages": {
    group: "Ghumioo coordination", nav: "Messages with Ghumioo", title: "Messages with Ghumioo",
    description: "Kathmandu to Pokhara · Request R8K",
    body: split(stack(section("Conversation", customerThread), section("Message Travel Operations",
      form("customer-message-preview", "Review message", textarea("customer-note", "Message", "Keep contact details and exact pickup addresses out of your message.")))),
      surface("Related offer", `<p>Offer H7Q · Hotels & Stays</p>`, actions(link("Review revised offer", "customer-revised", true)))),
  },
  "customer-message-preview": {
    group: "Ghumioo coordination", nav: "Message preview outcome", title: "Message preview complete",
    description: "The sample conversation represents the Ghumioo inbox.",
    body: actions(link("Back to the conversation", "customer-messages", true)),
  },
  "customer-revised": {
    group: "Ghumioo coordination", nav: "Revised offer", title: "Review the revised stay offer",
    description: "Offer H7Q · Version 2 · Review by 10 February, 18:00 NPT",
    body: stack(
      columns(surface("Previous version", facts(["Total", "NPR 18,000"], ["Availability", "Superseded"])),
        surface("Current version", facts(["Total", "NPR 17,500"], ["Change", "Price only"]))),
      section("Current service terms", currentStay),
      callout("Request finalization", "Ghumioo will ask the supplier to reconfirm these exact terms. This step creates no payment obligation or reservation."),
      actions(link("Request finalization", "customer-finalizing", true), link("Ask Ghumioo a question", "customer-messages"))),
  },
  "customer-finalizing": {
    group: "Deal and payment", nav: "Awaiting reconfirmation", title: "Supplier reconfirmation requested",
    description: "Stay deal C6R · Offer H7Q · Version 2",
    body: stack(callout("Awaiting supplier reconfirmation", "We’ll ask you to review the final terms after the supplier confirms availability and price."), locked,
      actions(link("Preview final terms", "customer-final-review", true), link("Back to request", "customer-status"))),
  },
  "customer-final-review": {
    group: "Deal and payment", nav: "Final deal review", title: "Review final stay terms",
    description: "Stay deal C6R · Exact offer H7Q version 2",
    body: split(
      stack(section("Supplier reconfirmed", currentStay, facts(["Reconfirmed", "9 February · 11:30 NPT"], ["Customer review by", "10 February · 18:00 NPT"])),
        section("Confirm your agreement", form("customer-payment", "Agree to final terms",
          check("agree-final", "I agree to the exact service, dates, price and terms above.")))),
      surface("What agreement means", `<p>Agreement records these terms. Verified payment and booking each have a separate status.</p>`, locked)),
  },
  "customer-payment": {
    group: "Deal and payment", nav: "Payment pending and identity locked", title: "Stay payment pending",
    description: "Stay deal C6R · Customer agreement recorded",
    body: split(
      stack(section("Deal status", facts(["Final terms", "Agreed"], ["Required payment", "Awaiting verification"], ["Booking", "Awaiting booking confirmation"])),
        locked, actions(link("Preview verified payment", "customer-disclosed", true))),
      surface("Service scope", rows(["Hotels & Stays", "Pokhara · 12–14 February · deal C6R"], ["Transport", "Separate service · no disclosure"] ))),
  },
  "customer-disclosed": {
    group: "Deal and payment", nav: "Identity available after payment", title: "Stay fulfilment details",
    description: "Stay deal C6R · Approved details for your Pokhara room",
    body: split(
      stack(callout("Payment verified for Hotels & Stays", "The approved stay details are available for deal C6R.", "success"),
        section("Your stay provider", facts(["Sample provider", "Example Stay A (fictional)"], ["Fulfilment contact", "stay-a@example.invalid"], ["Use", "Check-in coordination for this stay"])),
        section("Where to get help", actions(link("Message Ghumioo", "customer-messages", true)))),
      surface("Other services", rows(["Transport", "Identity locked for the separate service line"], ["Booking", "Check the booking status separately"]))),
  },
};

Object.assign(pages, {
  "supplier-coverage": {
    group: "Opportunities", nav: "Service coverage", title: "Geographic service coverage",
    description: "Manage the operating locations and service areas approved for your organization.",
    body: split(
      stack(section("Current service location", facts(["Branch reference", "Pokhara stay branch"], ["Category", "Hotels & Stays"], ["Location status", "Verified"], ["Coverage status", "Approved"])),
        section("Propose a coverage update", form("supplier-coverage-review", "Review coverage update",
          input("branch", "Service location", "Pokhara · Lakeside area", "required"),
          select("cat", "Service category", ["Hotels & Stays", "Transport"]),
          input("area", "Service area", "Pokhara municipality", "required")))),
      surface("Matching settings", `<p>Only approved, active coverage can qualify for new opportunities. Proposed changes go to Ghumioo for review.</p>`)),
  },
  "supplier-coverage-review": {
    group: "Opportunities", nav: "Coverage change review", title: "Coverage change review",
    description: "An authorized reviewer verifies the service category, branch and proposed service area.",
    body: stack(callout("Current coverage remains in effect", "New proposals stay pending until a geographic coverage approval is recorded."),
      actions(link("Back to service coverage", "supplier-coverage", true))),
  },
  "supplier-notification": {
    group: "Opportunities", nav: "New opportunity notifications", title: "New opportunity",
    description: "Notification preview · Opportunity O2N",
    body: split(
      section("In-app notification", callout("New eligible opportunity", "Sign in to your supplier workspace to review the opportunity."),
        actions(link("Open opportunity inbox", "supplier-inbox", true))),
      surface("Email and SMS preview", `<p>You have a new opportunity in your Ghumioo supplier workspace. Sign in to review it.</p>`, `<p class="fine">The portal shows current eligibility and deadlines after sign-in.</p>`)),
  },
  "supplier-inbox": {
    group: "Opportunities", nav: "Opportunity inbox", title: "Bidding opportunities",
    description: "Eligible customer requests for the active supplier workspace.",
    body: stack(section("Open for bids", rows(["Hotels & Stays · O2N", "Pokhara · 1 room · respond by 10 February, 12:00 NPT", ["Review opportunity O2N", "supplier-request"]])),
      section("Updates", rows(["Coverage and eligibility", "Review the operating locations and service areas used for matching.", ["See approved coverage", "supplier-coverage"]]))),
  },
  "supplier-request": {
    group: "Opportunities", nav: "Anonymous request detail", title: "Stay opportunity O2N",
    description: "Anonymized service requirements · Bid by 10 February, 12:00 NPT",
    body: split(
      stack(section("Requested stay", stayScope, facts(["Preference", "Breakfast included"], ["Access", "Ground-floor room or lift access"])),
        actions(link("Compose a bid", "supplier-bid", true), link("Message Ghumioo", "supplier-messages"))),
      surface("Opportunity scope", `<p>This opportunity covers one stay service in your supplier workspace.</p>`, locked)),
  },
  "supplier-bid": {
    group: "Bids", nav: "Bid composer", title: "Compose your stay bid",
    description: "Opportunity O2N · Hotels & Stays · 12–14 February 2027",
    body: split(
      surface("Bid details", form("supplier-bid-sent", "Preview submitted bid",
        input("bid-price", "Total in NPR", "18000", 'type="number" min="1" step="1" required'),
        select("bid-avail", "Availability", ["Available for requested dates", "Needs availability check"]),
        select("bid-meals", "Included meal", ["Breakfast for two", "Room only"]),
        textarea("bid-terms", "Additional terms", "State material service conditions. Leave out names, direct contact details and external links."))),
      surface("Requested service", stayScope, `<p class="fine">The bid is internal to your organization and Ghumioo. A separate anonymous offer can be published after policy checks.</p>`)),
  },
  "supplier-bid-sent": {
    group: "Bids", nav: "Bid submission status", title: "Stay bid submitted to Ghumioo",
    description: "Bid B4F · Version 1 · Opportunity O2N",
    body: stack(callout("Bid recorded", "Ghumioo received the internal bid for policy evaluation.", "success"),
      section("Submitted terms", facts(["Total", "NPR 18,000"], ["Availability", "12–14 February 2027"], ["Included", "Breakfast for two"])),
      actions(link("Review a bid revision", "supplier-revision", true), link("Message Ghumioo", "supplier-messages"))),
  },
  "supplier-revision": {
    group: "Bids", nav: "Bid revision", title: "Revise your stay bid",
    description: "Bid B4F · Review the change from version 1 before submitting version 2.",
    body: split(
      surface("Proposed version 2", form("supplier-revised", "Preview revised bid",
        input("revised-bid", "Revised total in NPR", "17500", 'type="number" min="1" step="1" required'),
        select("revised-meals", "Included meal", ["Breakfast for two", "Room only"]))),
      surface("Version 1", facts(["Total", "NPR 18,000"], ["Included", "Breakfast for two"]), `<p>Once the revision is submitted, the earlier version stays in history.</p>`)),
  },
  "supplier-revised": {
    group: "Bids", nav: "Revised bid status", title: "Revised bid submitted to Ghumioo",
    description: "Bid B4F · Version 2 · Opportunity O2N",
    body: stack(section("New bid terms", facts(["Total", "NPR 17,500"], ["Included", "Breakfast for two"], ["Availability", "12–14 February 2027"])),
      section("Revision history", rows(["Version 2", "Submitted to Ghumioo"], ["Version 1", "Superseded"])),
      actions(link("Preview supplier reconfirmation", "supplier-reconfirm", true))),
  },
  "supplier-messages": {
    group: "Ghumioo coordination", nav: "Messages with Ghumioo", title: "Messages with Ghumioo",
    description: "Your organization · Opportunity O2N · Stay bid B4F",
    body: split(
      stack(section("Conversation", supplierThread),
        section("Message Travel Operations", form("supplier-message-preview", "Review message", textarea("supplier-note", "Message", "Keep direct contact details and unrelated commercial information out of this message.")))),
      surface("Open request from Ghumioo", `<p>Check the revised price and whether breakfast remains included.</p>`, actions(link("Open negotiation request", "supplier-negotiate", true)))),
  },
  "supplier-message-preview": {
    group: "Ghumioo coordination", nav: "Message preview outcome", title: "Message preview complete",
    description: "This conversation is scoped to the supplier organization and opportunity.",
    body: actions(link("Back to the conversation", "supplier-messages", true)),
  },
  "supplier-negotiate": {
    group: "Ghumioo coordination", nav: "Negotiation response", title: "Respond to Ghumioo’s request",
    description: "Opportunity O2N · Existing bid B4F version 1",
    body: stack(section("Terms to review", facts(["Requested total", "NPR 17,500"], ["Keep included", "Breakfast for two"], ["Service dates", "12–14 February 2027"]),
      `<p>Propose a new bid version if the exact price or service terms change.</p>`),
      actions(link("Prepare revised bid", "supplier-revision", true), link("Discuss or decline with Ghumioo", "supplier-messages"))),
  },
  "supplier-reconfirm": {
    group: "Deal and payment", nav: "Supplier reconfirmation", title: "Reconfirm availability and terms",
    description: "Stay deal S9T · Bid B4F version 2 · Respond by 10 February, 12:00 NPT",
    body: split(
      stack(section("Exact terms", stayScope, facts(["Supplier total", "NPR 17,500"], ["Includes", "Breakfast · private bathroom"], ["Check-in", "After 14:00 NPT"])),
        section("Supplier confirmation", form("supplier-deal", "Reconfirm exact terms",
          check("confirm-terms", "I confirm the dates, quantity, availability, price and terms shown.")))),
      surface("If availability changed", `<p>Tell Ghumioo what changed. Updated terms need a new customer review.</p>`, actions(link("Report changed terms", "supplier-messages")))),
  },
  "supplier-deal": {
    group: "Deal and payment", nav: "Deal status", title: "Stay deal status",
    description: "Stay deal S9T · Opportunity O2N",
    body: stack(callout("Supplier reconfirmation recorded", "The final terms are with Ghumioo for customer agreement.", "success"),
      section("Milestones", rows(["Exact supplier terms", "Reconfirmed · B4F version 2"], ["Customer agreement", "Awaiting agreement"], ["Payment", "Awaiting customer agreement"])),
      locked, actions(link("Preview payment-pending state", "supplier-payment", true))),
  },
  "supplier-payment": {
    group: "Deal and payment", nav: "Payment pending and identity locked", title: "Stay deal awaiting verified payment",
    description: "Stay deal S9T · Agreement and reconfirmation recorded",
    body: split(
      stack(section("Payment and access", facts(["Payment", "Pending verification"], ["Customer details", "Locked"], ["Booking", "Awaiting booking confirmation"])),
        locked, actions(link("Preview verified payment", "supplier-disclosed", true))),
      surface("Fulfilment scope", facts(["Service", "One stay in Pokhara"], ["Dates", "12–14 February 2027"]))),
  },
  "supplier-disclosed": {
    group: "Deal and payment", nav: "Authorized customer details", title: "Authorized stay fulfilment details",
    description: "Stay deal S9T · Approved customer details for this service",
    body: split(
      stack(callout("Payment verified for this deal", "The approved details for check-in are available.", "success"),
        section("Customer details", facts(["Guest", "Example Traveller (fictional)"], ["Fulfilment contact", "traveller@example.invalid"], ["Use", "Check-in coordination for deal S9T"]), actions(link("Message Ghumioo", "supplier-messages", true)))),
      surface("Access scope", `<p>Use these details for this stay. Contact Ghumioo for any booking changes or assistance.</p>`)),
  },
});

const counts = (...pairs) => `<dl class="status-group">${pairs.map(([label, value]) =>
  `<div><dt>${label}</dt><dd>${value}</dd></div>`).join("")}</dl>`;

Object.assign(pages, {
  "ops-dashboard": {
    group: "Assigned work", nav: "Dashboard", title: "Travel operations",
    description: "Assigned work · Nepal time · Sample queue",
    body: split(
      stack(section("Needs attention", rows(
        ["Request R8K · Transport unmatched", "Review starting location and approved coverage · Today, 12:00 NPT", ["Review matching", "ops-matching"]],
        ["Request R8K · Stay price question", "Review a request from the customer · Today, 13:00 NPT", ["Open negotiation", "ops-negotiate"]],
        ["Deal D6R · Supplier terms due", "Track reconfirmation for the selected stay · Tomorrow, 12:00 NPT", ["Review deal", "ops-finalize"]])),
      section("Work queues", counts(["New requests", "3"], ["Active requests", "8"], ["Awaiting supplier bids", "4"], ["Awaiting customer decisions", "2"], ["Open negotiations", "2"], ["Unmatched requests", "1"]))),
      stack(surface("Upcoming deadlines", rows(["Offer expires", "10 February · 15:00 NPT"], ["Upcoming travel", "12 February · Kathmandu to Pokhara"])),
        surface("Deals", counts(["Awaiting supplier", "1"], ["Awaiting customer", "2"], ["Payment pending", "1"], ["Confirmed deals", "3"])))),
  },
  "ops-request": {
    group: "Assigned work", nav: "Travel request", title: "Travel request R8K",
    description: "Kathmandu to Pokhara · Current submission · Assigned case",
    body: split(
      stack(section("Service lines", sampleStay), section("Matching and responses",
        rows(["Stay opportunity O2N", "Matched · opportunity notification delivered · bid received"], ["Transport", "No eligible supplier · matching review due"]),
        actions(link("Review matching", "ops-matching", true), link("Compare internal bids", "ops-bids")))),
      surface("Case ownership", facts(["Assignment", "Travel Operations queue"], ["Request status", "Active"], ["Matching consent", "Current in this example"]),
        actions(link("Open internal notes", "ops-notes"), link("Open restricted audit", "ops-audit")))),
  },
  "ops-matching": {
    group: "Assigned work", nav: "Geographic matching", title: "Review geographic matching",
    description: "Request R8K · Matching decisions by service line",
    body: split(
      stack(section("Matching results",
        rows(["Hotels & Stays · Pokhara", "Service location anchor · two eligible organizations under the illustrated policy."],
          ["Transport · Kathmandu origin", "No eligible supplier inside the configured 50 km area."],
          ["Coverage-only candidate", "Outside radius · no opportunity created while exceptions await approval."])),
        section("Notification results", rows(["In app", "Opportunity available"], ["Email", "Sample delivery recorded"], ["SMS", "Sample retry pending"]))),
      surface("Decision context", facts(["Default radius", "50 km"], ["Rule shown", "Proposed straight-line measurement"], ["Expansion", "Owner policy required"]),
        callout("Proposed stay anchor", "Destination-based matching in Pokhara requires an approved category rule."), actions(link("Back to request", "ops-request", true)))),
  },
  "ops-bids": {
    group: "Assigned work", nav: "Internal bid comparison", title: "Compare internal stay bids",
    description: "Request R8K · Assigned case · Commercial access required",
    body: stack(section("Internal bids", columns(
      surface("Bid B4F · Version 2", facts(["Supplier amount", "NPR 17,500"], ["Eligibility", "Active"], ["Availability", "12–14 February"], ["Customer offer", "H7Q · revision ready"]), `<p class="fine">Version 1 is retained in the bid history.</p>`),
      surface("Bid B9P · Version 1", facts(["Supplier amount", "NPR 20,000"], ["Eligibility", "Active"], ["Availability", "12–14 February"], ["Customer offer", "P3M · published"]), `<p class="fine">No revision has been submitted for this bid.</p>`))),
      actions(link("Review customer offer publication", "ops-publish", true))),
  },
  "ops-customer": {
    group: "Communications", nav: "Customer conversation", title: "Customer conversation",
    description: "Request R8K · Customer channel · Assigned inbox",
    body: split(
      stack(section("Customer thread", timeline(
        ["Customer", "9 February · 10:20 NPT", "Could you check whether breakfast can stay included at NPR 17,500?"],
        ["Travel Operations", "9 February · 10:38 NPT", "We’re checking the price and inclusions. We’ll send an updated offer for your review if the terms change."])),
      section("Reply to customer", form("ops-customer-preview", "Review reply",
        textarea("ops-customer-note", "Customer-facing message", "Review the message for supplier identity and internal commercial information.")))),
      surface("Assigned case", facts(["Channel", "Customer ↔ Ghumioo"], ["Unread", "0 in this example"]),
        actions(link("Review negotiation", "ops-negotiate"), link("Open internal notes", "ops-notes")))),
  },
  "ops-customer-preview": {
    group: "Communications", nav: "Customer reply preview", title: "Review customer reply",
    description: "Only the customer channel is in scope for this reply.",
    body: actions(link("Back to customer conversation", "ops-customer", true)),
  },
  "ops-supplier": {
    group: "Communications", nav: "Supplier conversation", title: "Supplier conversation",
    description: "Opportunity O2N · Supplier channel · Assigned inbox",
    body: split(
      stack(section("Supplier thread", timeline(
        ["Travel Operations", "9 February · 10:45 NPT", "Can you confirm an all-in price of NPR 17,500 for the two-night stay with breakfast and the same check-in terms?"],
        ["Supplier workspace", "9 February · 11:05 NPT", "Breakfast and the stated check-in terms can remain included. We’ll submit an updated bid."])),
      section("Reply to this workspace", form("ops-supplier-preview", "Review reply",
        textarea("ops-supplier-note", "Supplier-facing message", "Review the message for customer identity, budget and competing bids.")))),
      surface("Assigned scope", facts(["Channel", "Supplier ↔ Ghumioo"], ["Opportunity", "O2N"], ["Unread", "1 in this example"]),
        actions(link("Review internal bid", "ops-bids"), link("Open internal notes", "ops-notes")))),
  },
  "ops-supplier-preview": {
    group: "Communications", nav: "Supplier reply preview", title: "Review supplier reply",
    description: "Only the supplier organization for opportunity O2N is in scope for this reply.",
    body: actions(link("Back to supplier conversation", "ops-supplier", true)),
  },
  "ops-notes": {
    group: "Communications", nav: "Internal notes and assignment", title: "Internal case notes",
    description: "Request R8K · Staff-only record",
    body: split(
      stack(section("Case log", timeline(["Assigned travel agent", "9 February · 10:40 NPT", "Confirm breakfast and check-in terms before any revised offer is published."])),
        section("Draft an internal note", form("ops-note-preview", "Preview internal note", textarea("ops-internal-note", "Internal note", "Record a decision, risk or next action for assigned staff.")))),
      surface("Ownership and escalation", facts(["Assigned to", "Travel Operations queue"], ["Next review", "9 February · 13:00 NPT"], ["Transfer", "Supervisor approval illustrated"]),
        actions(link("Open negotiation", "ops-negotiate")))),
  },
  "ops-note-preview": {
    group: "Communications", nav: "Internal note preview", title: "Review internal note",
    description: "This note belongs to the case record and stays within authorized operations.",
    body: actions(link("Back to internal notes", "ops-notes", true)),
  },
  "ops-negotiate": {
    group: "Communications", nav: "Negotiation management", title: "Manage the stay negotiation",
    description: "Request R8K · Offer H7Q · Base version 1",
    body: split(
      stack(section("Structured negotiation request", facts(["Requested change", "Price · NPR 17,500"], ["Keep included", "Breakfast for two"], ["Current state", "Supplier revision received"], ["Response deadline", "9 February · 13:00 NPT"])),
        section("Available work", rows(["Customer side", "Share a customer-safe progress update.", ["Open customer conversation", "ops-customer"]],
          ["Supplier side", "Clarify only the relevant terms with the matched workspace.", ["Open supplier conversation", "ops-supplier"]]))),
      surface("Next action", `<p>Review bid B4F version 2, check disclosure policy and prepare a customer-facing revision.</p>`,
        actions(link("Review revised offer", "ops-publish", true)))),
  },
  "ops-publish": {
    group: "Offers and deals", nav: "Offer publication and revision", title: "Review anonymous offer publication",
    description: "Offer H7Q · Candidate version 2 · Internal source B4F v2",
    body: split(
      stack(section("Customer-facing content", currentStay),
        section("Check before publication", rows(["Identity and links", "No identifying details in the illustrated projection."], ["Material terms", "Dates, quantity, accessibility, inclusions, exclusions, and check-in reviewed."])),
        actions(link("Preview published revision", "ops-published", true), link("Back to internal bids", "ops-bids"))),
      surface("Publication record", facts(["Previous version", "H7Q version 1"], ["Change", "Price revised"], ["Review path", "Assigned manual review sample"]))),
  },
  "ops-published": {
    group: "Offers and deals", nav: "Published offer state", title: "Revised offer available for review",
    description: "Offer H7Q · Version 2 · Customer must review new terms",
    body: stack(callout("Customer-facing revision recorded", "The previous version remains available in the authorized history.", "success"),
      actions(link("Preview deal finalization", "ops-finalize", true))),
  },
  "ops-finalize": {
    group: "Offers and deals", nav: "Deal finalization", title: "Finalize the stay deal",
    description: "Deal D6R · Stay service line · Assigned case",
    body: split(
      stack(section("Exact final terms", currentStay), section("Required milestones",
        rows(["Offer version", "H7Q version 2"], ["Supplier bid version", "B4F version 2"], ["Supplier reconfirmation", "Recorded for this version"], ["Customer agreement", "Awaiting exact terms agreement"])),
        actions(link("Review payment and disclosure status", "ops-disclosure", true))),
      surface("Scope and timing", facts(["Selected service", "Hotels & Stays only"], ["Expires", "10 February · 18:00 NPT"], ["Booking", "Separate confirmation"], ["Identity status", "Locked"]))),
  },
  "ops-disclosure": {
    group: "Offers and deals", nav: "Payment and disclosure", title: "Payment and disclosure status",
    description: "Deal D6R · Status overview · Sensitive evidence requires separate authority",
    body: split(
      stack(section("Stay deal D6R", facts(["Final agreement", "Recorded"], ["Supplier terms", "Reconfirmed"], ["Payment", "Pending verification"], ["Disclosure", "Locked"])),
        section("Transport service line", facts(["Payment", "No verified requirement"], ["Disclosure", "Locked"])),
        actions(link("Preview verified status", "ops-verified", true))),
      surface("Authorization", `<p>Verification comes from the authorized payment process. Staff see the minimum status required for the assigned case.</p>`)),
  },
  "ops-verified": {
    group: "Offers and deals", nav: "Verified disclosure status", title: "Stay disclosure authorized",
    description: "Deal D6R · Status for authorized operations",
    body: stack(callout("Payment verified and disclosure recorded", "Approved fulfilment details are available to the customer and selected supplier for the stay only.", "success"),
      section("Other requested services", rows(["Transport", "Disclosure remains locked"])),
      actions(link("Review restricted audit", "ops-audit", true))),
  },
  "ops-audit": {
    group: "Oversight", nav: "Restricted operational audit", title: "Restricted operational audit",
    description: "Deal D6R · Scoped event metadata · Review permission required",
    body: split(
      section("Recorded events", rows(["Deal terms finalized", "Offer H7Q version 2 · Stay service · Event F6V"], ["Payment verification recorded", "Stay payment requirement · Event P3D"], ["Disclosure authorized", "Stay deal and service line · Event A9T"])),
      surface("Evidence access", `<p>Event details and sensitive evidence have separate access controls. Audit access itself is recorded.</p>`)),
  },
});

let currentId = "";

function render(id, focus = false) {
  const page = pages[id];
  const role = id.split("-")[0];
  currentId = id;
  document.title = `${page.title} · Ghumioo wireframes`;
  for (const roleLink of document.querySelectorAll("[data-role]")) {
    if (roleLink.dataset.role === role) roleLink.setAttribute("aria-current", "true");
    else roleLink.removeAttribute("aria-current");
  }

  const groups = new Map();
  for (const [key, value] of Object.entries(pages)) {
    if (!key.startsWith(`${role}-`)) continue;
    const list = groups.get(value.group) ?? [];
    list.push(`<li><a href="#${key}"${key === id ? ' aria-current="page"' : ""}>${value.nav}</a></li>`);
    groups.set(value.group, list);
  }
  index.innerHTML = [...groups].map(([group, list]) =>
    `<p class="group-label">${group}</p><ul aria-label="${group}">${list.join("")}</ul>`).join("");

  screen.innerHTML = `<div class="page-title"><p class="breadcrumbs"><span>${roleNames[role]}</span><span>${page.group}</span></p>
    <h1>${page.title}</h1><p>${page.description}</p></div>${page.body}`;
  if (focus) {
    picker.open = wide.matches;
    window.scrollTo(0, 0);
    screen.focus({ preventScroll: true });
  }
}

function selectFromHash(focus = false) {
  const key = location.hash.slice(1);
  if (key === "screen" && currentId) {
    screen.focus();
    return;
  }
  const next = Object.hasOwn(pages, key) ? key : "customer-start";
  if (next !== currentId) render(next, focus);
}

picker.open = wide.matches;
wide.addEventListener("change", (event) => { picker.open = event.matches; });
window.addEventListener("hashchange", () => selectFromHash(true));
document.addEventListener("submit", (event) => {
  const next = event.target.dataset.previewNext;
  if (!next) return;
  event.preventDefault();
  location.hash = next;
});
selectFromHash();
