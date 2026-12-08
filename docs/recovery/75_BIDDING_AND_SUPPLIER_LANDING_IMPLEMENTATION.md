# Travel Bidding and supplier landing implementation

`/custom-trips` opens with the trip planner. Its destination, date flexibility, headcount, duration, service and estimated budget travel through an allowlisted handoff. Pokhara, Mustang and Chitwan examples prefill the editable form. The budget slider accepts keyboard input and the numeric field accepts NPR amounts above the slider limit. The Bus Rentals route keeps its existing charter summary, source attribution and auth return before the planner opens.

`/partners` opens the supplier programme. It groups the 14 categories from the central configuration and links each category to its canonical discovery route. The application action reaches `/partners/apply`, which explains the current status and links existing suppliers to verified sign-in and their organization list.

Both pages retain the shared footer and use existing licensed photography with in-page credits. Chromium inspection covered CSS widths of 1440, 1280, 768, 390, 360, 320 and 667 px, including short phone and landscape viewports. All 16 landing scans reported zero WCAG 2 A/AA and 2.1 A/AA axe violations and zero horizontal document overflow.

[Landing screenshots and responsive evidence](../../references/recovery/bidding-supplier-design/)
