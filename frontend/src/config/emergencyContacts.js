export const emergencyContacts = [
  {
    id: 'police',
    label: 'Police',
    number: '991',
    verified: false,
    source: 'Provider verification pending',
  },
  {
    id: 'national-gbv-hotline',
    label: 'National GBV hotline',
    number: '7711',
    verified: false,
    source: 'Public sources (per task brief): toll-free; EWLA and Ethio Telecom; Amharic, Afaan Oromoo, Tigrinya. Provider verification pending.',
  },
]

// TODO: Confirm the EWLA landline with EWLA; available sources disagree.
// Do not add other numbers until each number is verified with its provider.

if (import.meta.env?.DEV) {
  emergencyContacts
    .filter((entry) => entry.verified !== true)
    .forEach((entry) => console.warn('[config] Emergency contact is unverified and hidden:', entry.id))
}
