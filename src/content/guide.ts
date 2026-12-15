// The single source for the in-app Help page and the generated FEATURES.md / USER-GUIDE.md (npm run make:docs).
export interface GuideSection { id: string; title: string; steps: string[] }
export interface FeatureGroup { title: string; items: string[] }

export const FEATURES: FeatureGroup[] = [
  { title: 'Works anywhere', items: [
    'Installs on a phone or laptop like an app and works with no signal after the first visit.',
    'Everything is stored on your own device. There is no server, no account and no tracking. Customer details are never sent anywhere.',
    'Updates arrive by themselves when you are online (a blue “Update now” bar). Your customers and settings are never touched by an update.',
    'Six colour themes, and Light, Dark or Match-my-phone.',
  ] },
  { title: 'Enrol a customer', items: [
    'Four-step form: Business, Contact, Category, Review & KYC.',
    'Drafts save themselves a moment after you stop typing, once the business name is entered. A warning appears before you leave unsaved work.',
    'GSTIN, PAN and IEC are checked properly (format and check character). The state must agree with the GSTIN, and the PAN with the GSTIN. Saving a draft is never blocked.',
    'Categories (Direct Exporter, DNK Aggregator, Commercial, BNPL / Corporate, Other, or your own) add their own extra fields.',
    'Choose which questions are Required, Optional or Hidden, and rename them, in Settings → Form Fields.',
    'KYC checklist per customer with your own default list (Settings → Form Fields).',
    'Follow-up dates, agreement start and term with the end date worked out, notes.',
  ] },
  { title: 'Produce the paperwork', items: [
    'Official Word forms filled automatically from the customer’s details: application, agreement, DDP addendum, annexure, undertakings.',
    'Each category gets the right set of forms, marked mandatory or optional. You can change the set in Settings → Document Rules.',
    'Download one form as Word, or all of them in one ZIP, or print / save as PDF from the print preview.',
    'Reference numbers are issued only when you really download or print. The same customer keeps the same number if you regenerate; a new customer gets the next number. Each customer page lists the numbers issued.',
    'Add your own Word forms (with {{tags}}) or HTML print templates. A tag list shows what can be filled.',
  ] },
  { title: 'Official forms stay up to date', items: [
    'When head office publishes a new or corrected form, it arrives with the next app update.',
    'A form you never changed updates quietly, and an “Undo update” button keeps the earlier file.',
    'A form you replaced with your own file is never overwritten: you choose Keep mine, Use new, or Download new to compare.',
    'A document rule you removed or changed is never put back by an update.',
  ] },
  { title: 'Know what needs attention', items: [
    'Dashboard: totals, counts for the categories you choose, drafts waiting, follow-ups due, agreements ending in 60 days or expired in the last 90 days.',
    'Search customers by name, GSTIN, IEC, mobile or record number; filter by category and status.',
    'A set-up checklist helps a new ME get started.',
  ] },
  { title: 'Keep your data safe', items: [
    'Export customers to Excel or CSV, filtered by category, status and text.',
    'Backup everything to one file and restore it (replace everything, or merge into what you have). Backups include your settings, forms and issued numbers.',
    'A reminder appears when the last backup is more than 14 days old.',
    'Every shown page of HTML is cleaned of anything that could run scripts or load content from the internet.',
  ] },
];

export const GUIDE: GuideSection[] = [
  { id: 'start', title: 'Getting started (first 5 minutes)', steps: [
    'Open the link your office gave you while you are online. Wait a few seconds for “Official forms loaded” to appear in Forms & Templates.',
    'Install it: on Android tap Install app (or the browser menu → Add to Home screen). On iPhone use Share → Add to Home Screen.',
    'Open Settings → ME & Office and enter your name, designation, office and address. These print on every document.',
    'Open Settings → Form Fields and choose which questions are Required, Optional or Hidden. Skip anything you never ask.',
    'Optional: Settings → Appearance to pick Light or Dark and a colour.',
    'Take your first backup: open Export & Backup and tap Backup. Do this again regularly.',
  ] },
  { id: 'enrol', title: 'Enrol a customer', steps: [
    'Tap New customer. Step 1, Business: names, GSTIN, PAN, IEC, constitution. Typing a GSTIN fills the PAN for you.',
    'Step 2, Contact: addresses, contact person, mobile, email and who signs.',
    'Step 3, Category: pick the category, then fill its extra questions and the services, payment mode and agreement dates.',
    'Step 4, Review & KYC: check everything, tick which KYC papers you received, add a follow-up date and notes.',
    'Messages in red tell you exactly what to fix. Tap Save as Draft at any time: a draft is allowed to be incomplete. Tap Complete & Save Customer when it is ready.',
    'You do not have to remember to save: once the business name is there, the draft saves itself and shows “Draft saved automatically”.',
  ] },
  { id: 'docs', title: 'Make the documents', steps: [
    'Open Generate docs and choose the customer.',
    'The forms for that customer’s category are ticked. Untick what you do not need. Forms marked “mandatory” are the ones the category needs.',
    'Check the reference number. It is only used up when you download or print. To use a different number, type it; to get a fresh number for a customer who already has one, tick Use a new number instead.',
    'Choose Download ZIP (all ticked forms), the download button on one form, or A4 Print / PDF to preview and then print or save as PDF.',
    'A form that cannot be filled shows a plain message (for example a Word file with a wrong tag). Nothing is lost and the other forms still download.',
    'See every number issued to a customer on their page, under Issued documents.',
  ] },
  { id: 'find', title: 'Find and follow up customers', steps: [
    'Customers: search by name, GSTIN, IEC, mobile or record number. Filter by category or status.',
    'Open a customer to see details, tick KYC papers as they arrive, see issued documents and the activity log.',
    'The Dashboard shows follow-ups that are due and agreements that end soon or ended in the last 90 days. Tap Choose category cards to pick which category counts you see.',
  ] },
  { id: 'forms', title: 'Forms & Templates', steps: [
    'Each form is labelled Word or HTML print. Use Preview to look at one, Replace to swap in your own .docx, or Archive to hide it.',
    'When the app shows “Update available” for a form you replaced, choose Keep mine, Use new, or Download new to compare first.',
    'When a form updated by itself, an Undo update button brings back the earlier file.',
    'Upload .docx adds your own form. Use {{tag}} placeholders (see the Placeholder tag reference). Every form needs its own code.',
    'To make an HTML print template tap HTML template and design it with the live preview.',
  ] },
  { id: 'settings', title: 'Settings', steps: [
    'ME & Office: your details, reference number prefix and next number, default place and default agreement term.',
    'Form Fields: Required, Optional or Hidden for each standard question, your own wording, and your Default KYC checklist.',
    'Categories & Fields: add or edit categories and the extra questions each one asks.',
    'Document Rules: which forms each category gets, mandatory or optional.',
    'Appearance: Light, Dark or Match my phone, and six colour themes. Only changes this device.',
    'About & Updates: your version and a button to check for a new one.',
  ] },
  { id: 'safe', title: 'Keep your data safe', steps: [
    'Your data lives only on this device. If the phone is lost, reset or cleared, the data is gone unless you have a backup.',
    'Export & Backup → Backup saves one file. Save it to Google Drive, email it to yourself, or copy it to a computer.',
    'To restore, choose the backup file. Replace everything is for a new phone; Merge adds the customers you do not already have.',
    'Export customers to Excel or CSV from the same page, filtered if you wish.',
    'On iPhone, install the app to the Home Screen: Safari can otherwise clear data from sites you do not open for weeks.',
  ] },
  { id: 'help', title: 'If something goes wrong', steps: [
    '“Could not check for form updates”: you are offline or the link is down. The forms you already have keep working. Try again when you have signal.',
    '“Update available” will not go away for a form: choose Keep mine or Use new.',
    'The number is “already issued to another customer”: choose a different number, or clear your typed number to use the next free one.',
    'GSTIN “does not pass its check”: a character is mistyped. Compare it with the GST certificate letter by letter.',
    'A draft seems missing: look in Customers with Status = Draft.',
    'App looks old after an update: close it completely and open it again.',
  ] },
];
