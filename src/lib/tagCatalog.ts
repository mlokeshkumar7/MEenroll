// Single source of truth for every {{tag}} usable in .docx and HTML templates.
// Phase 3 builds the merge-data object from this same list, and the
// "Placeholder Tag Reference" panel renders it with one-click copy.

export interface TagDef {
  tag: string; // without braces
  label: string;
  group: TagGroup;
  example: string;
}

export type TagGroup =
  | 'Business'
  | 'Contact & Signatory'
  | 'Contract Profile'
  | 'Category Dynamic Fields'
  | 'ME & Office Profile'
  | 'Date & Reference';

export const TAG_GROUPS: TagGroup[] = [
  'Business', 'Contact & Signatory', 'Contract Profile',
  'Category Dynamic Fields', 'ME & Office Profile', 'Date & Reference',
];

export const TAG_CATALOG: TagDef[] = [
  // Business
  { group: 'Business', tag: 'legal_name', label: 'Legal name', example: 'Raydiant Agro Foods' },
  { group: 'Business', tag: 'trade_name', label: 'Trade name', example: 'Raydiant' },
  { group: 'Business', tag: 'gstin', label: 'GSTIN', example: '33ALOPA7076K2ZT' },
  { group: 'Business', tag: 'iec', label: 'IEC number', example: 'ALOPA7076K' },
  { group: 'Business', tag: 'pan', label: 'PAN', example: 'ALOPA7076K' },
  { group: 'Business', tag: 'cin', label: 'CIN (companies / LLP)', example: 'U12345TN2020PTC123456' },
  { group: 'Business', tag: 'constitution', label: 'Business constitution', example: 'Proprietorship' },
  { group: 'Business', tag: 'registered_address', label: 'Registered office address', example: 'Plot 33, Adambakkam' },
  { group: 'Business', tag: 'business_address', label: 'Address where articles are generated', example: 'Plot 33, Adambakkam' },
  { group: 'Business', tag: 'correspondence_address', label: 'Correspondence address', example: 'Plot 33, Adambakkam' },
  { group: 'Business', tag: 'registered_address_full', label: 'Registered address + city, state – PIN', example: 'Plot 33, Adambakkam, Chennai, Tamil Nadu – 600088' },
  { group: 'Business', tag: 'business_address_full', label: 'Business address + city, state – PIN', example: 'Plot 33, Adambakkam, Chennai, Tamil Nadu – 600088' },
  { group: 'Business', tag: 'correspondence_address_full', label: 'Correspondence address + city, state – PIN', example: 'Plot 33, Adambakkam, Chennai, Tamil Nadu – 600088' },
  { group: 'Business', tag: 'city', label: 'City', example: 'Chennai' },
  { group: 'Business', tag: 'state', label: 'State / UT', example: 'Tamil Nadu' },
  { group: 'Business', tag: 'pin_code', label: 'PIN code', example: '600088' },
  { group: 'Business', tag: 'country_of_establishment', label: 'Country of establishment', example: 'India' },
  { group: 'Business', tag: 'ioss', label: 'IOSS number', example: 'IM1234567890' },

  // Contact & signatory
  { group: 'Contact & Signatory', tag: 'contact_name', label: 'Contact person', example: 'K Ajasudeen' },
  { group: 'Contact & Signatory', tag: 'contact_designation', label: 'Contact designation', example: 'Proprietor' },
  { group: 'Contact & Signatory', tag: 'mobile', label: 'Mobile', example: '6382488328' },
  { group: 'Contact & Signatory', tag: 'alt_mobile', label: 'Alternate mobile', example: '9876543210' },
  { group: 'Contact & Signatory', tag: 'email', label: 'Email', example: 'name@example.com' },
  { group: 'Contact & Signatory', tag: 'signatory_name', label: 'Authorised signatory', example: 'K Ajasudeen' },
  { group: 'Contact & Signatory', tag: 'signatory_designation', label: 'Signatory designation', example: 'Proprietor' },
  { group: 'Contact & Signatory', tag: 'signatory_capacity', label: 'Signatory capacity', example: 'PROPRIETOR' },

  // Contract profile
  { group: 'Contract Profile', tag: 'services', label: 'Services availed (comma list)', example: 'International EMS, ITPS' },
  { group: 'Contract Profile', tag: 'commercial_type', label: 'Commercial / Non-Commercial', example: 'Commercial' },
  { group: 'Contract Profile', tag: 'national_account', label: 'National account (Yes/No)', example: 'No' },
  { group: 'Contract Profile', tag: 'booking_locations', label: 'Booking locations / nodal office', example: 'IBC Chennai' },
  { group: 'Contract Profile', tag: 'payment_mode', label: 'Mode of payment', example: 'Advance Deposit' },
  { group: 'Contract Profile', tag: 'is_govt_entity', label: 'Govt / PSU / Bank (Yes/No)', example: 'No' },
  { group: 'Contract Profile', tag: 'expected_monthly_postage', label: 'Expected monthly postage (Rs.)', example: '50000' },
  { group: 'Contract Profile', tag: 'monthly_articles', label: 'Approx. articles per month', example: '200' },
  { group: 'Contract Profile', tag: 'billing_cycle', label: 'Billing cycle', example: '30 Days' },
  { group: 'Contract Profile', tag: 'agreement_term_years', label: 'Agreement term (years)', example: '2' },
  { group: 'Contract Profile', tag: 'customer_id', label: 'India Post Customer ID', example: '1234567' },
  { group: 'Contract Profile', tag: 'contract_id', label: 'India Post Contract ID', example: 'CN-0001' },
  { group: 'Contract Profile', tag: 'category_name', label: 'Customer category', example: 'Direct Exporter' },
  { group: 'Contract Profile', tag: 'record_number', label: 'Local record number', example: 'CUST-2026-0001' },

  // Category dynamic (defaults; any custom field key also becomes {{snake_case_key}})
  { group: 'Category Dynamic Fields', tag: 'nature_of_business', label: 'Nature of business', example: 'Food exports' },
  { group: 'Category Dynamic Fields', tag: 'products_exported', label: 'Products exported', example: 'Spices, tea' },
  { group: 'Category Dynamic Fields', tag: 'hs_codes', label: 'HS codes', example: '09109100' },
  { group: 'Category Dynamic Fields', tag: 'monthly_volume', label: 'Monthly volume', example: '300' },
  { group: 'Category Dynamic Fields', tag: 'destination_countries', label: 'Destination countries', example: 'USA, UK, UAE' },
  { group: 'Category Dynamic Fields', tag: 'business_plan_summary', label: 'Business plan summary', example: '…' },

  // ME & Office
  { group: 'ME & Office Profile', tag: 'me_name', label: 'ME name', example: 'A. Kumar' },
  { group: 'ME & Office Profile', tag: 'application_to_line1', label: 'Application addressee (first line)', example: 'The Superintendent,' },
  { group: 'ME & Office Profile', tag: 'application_to_line2', label: 'Application addressee (other lines)', example: 'Foreign Post, Chennai-1.' },
  { group: 'ME & Office Profile', tag: 'me_designation', label: 'ME designation', example: 'Marketing Executive' },
  { group: 'ME & Office Profile', tag: 'me_employee_id', label: 'Employee ID', example: '1234567' },
  { group: 'ME & Office Profile', tag: 'office_name', label: 'Office / unit', example: 'International Business Centre' },
  { group: 'ME & Office Profile', tag: 'division_name', label: 'Division', example: 'Chennai City South' },
  { group: 'ME & Office Profile', tag: 'office_address', label: 'Office address', example: 'Chennai' },
  { group: 'ME & Office Profile', tag: 'office_pin', label: 'Office PIN', example: '600016' },
  { group: 'ME & Office Profile', tag: 'witness1_name', label: 'Witness 1 name', example: '' },
  { group: 'ME & Office Profile', tag: 'witness1_address', label: 'Witness 1 address', example: '' },
  { group: 'ME & Office Profile', tag: 'witness2_name', label: 'Witness 2 name', example: '' },
  { group: 'ME & Office Profile', tag: 'witness2_address', label: 'Witness 2 address', example: '' },

  // Date & ref
  { group: 'Date & Reference', tag: 'document_date', label: 'Document date (DD/MM/YYYY)', example: '12/12/2026' },
  { group: 'Date & Reference', tag: 'agreement_day', label: 'Day with suffix', example: '12th' },
  { group: 'Date & Reference', tag: 'agreement_month', label: 'Month name', example: 'December' },
  { group: 'Date & Reference', tag: 'agreement_year', label: 'Year', example: '2026' },
  { group: 'Date & Reference', tag: 'agreement_start_date', label: 'Agreement start date (from wizard)', example: '12/12/2026' },
  { group: 'Date & Reference', tag: 'agreement_end_date', label: 'Agreement end date', example: '11/12/2028' },
  { group: 'Date & Reference', tag: 'ref_number', label: 'Reference / agreement no.', example: 'IBC/ME/2026-27/0001' },
  { group: 'Date & Reference', tag: 'place', label: 'Place of execution', example: 'Chennai' },
];

/** customFields key (camelCase) -> template tag (snake_case) */
export const keyToTag = (key: string): string =>
  key.replace(/([a-z0-9])([A-Z])/g, '$1_$2').replace(/[^a-zA-Z0-9]+/g, '_').toLowerCase();
