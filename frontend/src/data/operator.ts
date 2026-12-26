/**
 * Who runs the site, shown in the Impressum and the privacy notice.
 * Public on the website and in this repository. tests/unit/legal.test.tsx
 * fails while a field is empty, so an incomplete Impressum cannot be merged.
 */
export const OPERATOR = {
  name: 'Pascal Nague',
  street: 'Wiesenstr. 46',
  city: '67655 Kaiserslautern',
  email: 'naguepascal5@gmail.com',
}
