# What to check on a real phone (I could not test these)

Use the installed app on one Android phone and one iPhone, with a real customer-sized test record.

1. **Update arrives.** Install the old version, publish 1.2.0, open the app online: tap *Update*. Forms & Templates shows the sync result. Then switch to flight mode and reopen: the forms still work.
2. **Existing data survives.** Customers, drafts, your settings, field settings and KYC lists look exactly as before the update. Your own replaced Word form shows *Update available* (not overwritten).
3. **Undo.** Change a shipped form on GitHub, update the phone, open Templates: the form updated and **Undo update** brings the old file back and stays back after restarting the app.
4. **Auto-save.** Start a new customer, type the business name, wait 2 seconds ("Draft saved automatically"), swipe the app away, reopen: the draft is on the dashboard. Type a long note and close the app at once: at most the last few seconds are lost.
5. **Leave warning.** Type a mobile number with no business name, tap Back or another tab: you are asked. Close the browser tab: the browser asks.
6. **Numbers.** Open Generate and Print preview, close it: no number used (check Settings → next number). Tap Print, then print again: same number. Download one Word file, then the ZIP: same number. A second customer gets the next number. Customer page lists "Issued documents".
7. **Print / Save as PDF** on iPhone Safari and Android Chrome: page breaks and the reference number look right.
8. **Excel export** opens in the phone's spreadsheet app (Excel, Sheets, Numbers) with the same columns; CSV opens with ₹ and Tamil text intact.
9. **Validation.** Type a real GSTIN with one wrong character: clear message. Choose the wrong state: message. Save as Draft with those errors: allowed.
10. **Backup round trip.** Make a backup, restore it on a second device (Replace), then publish an update: nothing the ME deleted comes back.
11. **iOS storage.** iOS can clear a website's data after weeks of not opening it if the app is not installed to the Home Screen; confirm the installed app keeps its data over a week.
