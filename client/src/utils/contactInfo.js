import { brandConfig } from '../config/brandConfig';

const DEFAULT_PHONE_PRIMARY = '+91 86306 63134';
const DEFAULT_PHONE_SECONDARY = '+91 82668 21388';
const DEFAULT_PHONE_TERTIARY = '+91 74520 13333';
const DEFAULT_EMAIL = brandConfig?.contact?.email || 'Kuldeeprajput5262@gmail.com';
const DEFAULT_ADDRESS = brandConfig?.contact?.address || 'A12–16, Main Patpad Ganj Industrial Area, Delhi – 110092, India';
const DEFAULT_HOURS = brandConfig?.contact?.hours || 'Mon - Sat: 9:00 AM - 7:00 PM IST';

const normalizePhoneList = (primaryStr, secondaryStr) => {
  const combined = [primaryStr, secondaryStr].filter(Boolean).join(' / ');
  const parts = combined
    .split(/[/,|\n•]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const unique = [];
  for (const p of parts) {
    if (!unique.includes(p)) unique.push(p);
  }
  return unique;
};

const toTelHref = (phoneStr) => {
  const digits = String(phoneStr || '').replace(/[^\d+]/g, '');
  return digits ? `tel:${digits}` : '#';
};

export function resolveContactInfo(content = null, storeSettings = null) {
  const pageContact = content?.pages?.contact || {};
  const socialLinks = content?.navigation?.socialLinks || {};

  const title = pageContact.title || "LET'S CONNECT.";
  const description = pageContact.description || 'Have a question or need information? Reach out to RK Nutrition.';

  const email =
    pageContact.officialEmail ||
    pageContact.email ||
    storeSettings?.supportEmail ||
    storeSettings?.contactEmail ||
    DEFAULT_EMAIL;

  const address =
    pageContact.address ||
    storeSettings?.warehouseAddress ||
    DEFAULT_ADDRESS;

  const businessHours =
    pageContact.deskHours ||
    pageContact.businessHours ||
    storeSettings?.businessHours ||
    storeSettings?.operatingHours ||
    DEFAULT_HOURS;

  const rawPrimaryPhone =
    pageContact.supportPhone ||
    pageContact.phone ||
    storeSettings?.supportPhone ||
    `${DEFAULT_PHONE_PRIMARY} / ${DEFAULT_PHONE_SECONDARY} / ${DEFAULT_PHONE_TERTIARY}`;

  const rawSecondaryPhone =
    pageContact.secondaryPhone ||
    storeSettings?.secondaryPhone ||
    '';

  const phoneStrings = normalizePhoneList(rawPrimaryPhone, rawSecondaryPhone);
  const effectivePhones = phoneStrings.length > 0 ? phoneStrings : [DEFAULT_PHONE_PRIMARY, DEFAULT_PHONE_SECONDARY, DEFAULT_PHONE_TERTIARY];

  const labels = ['Customer Care / Orders', 'Support Desk', 'Direct Support'];
  const phones = effectivePhones.map((num, idx) => ({
    label: labels[idx] || `Support Line ${idx + 1}`,
    number: num,
    href: toTelHref(num)
  }));

  const primaryPhone = phones[0]?.number || DEFAULT_PHONE_PRIMARY;
  const whatsappDigits = primaryPhone.replace(/\D/g, '') || '918630663134';
  const whatsappUrl = socialLinks.whatsapp || pageContact.whatsapp || `https://wa.me/${whatsappDigits}`;
  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;

  return {
    title,
    description,
    email,
    address,
    businessHours,
    phones,
    primaryPhone,
    whatsappUrl,
    getWhatsappChatUrl: (text) =>
      `${whatsappUrl}${whatsappUrl.includes('?') ? '&' : '?'}text=${encodeURIComponent(text || 'Hi RK Nutrition, I have an inquiry about your supplements.')}`,
    mapsUrl
  };
}
