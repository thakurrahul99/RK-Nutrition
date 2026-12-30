/**
 * Optimizes Cloudinary image delivery URLs for responsive display sizes.
 * Adds f_auto, q_auto, and width constraints without modifying non-Cloudinary URLs.
 */
export function optimizeImageUrl(url, { width = 480, crop = 'limit' } = {}) {
  if (!url || typeof url !== 'string') return url;
  const marker = '/image/upload/';
  if (!url.includes('res.cloudinary.com')) return url;
  const idx = url.indexOf(marker);
  if (idx === -1) return url;

  const afterUpload = url.slice(idx + marker.length);
  // Skip if URL already contains Cloudinary transformation directives
  if (/^(f_auto|q_auto|w_\d+|c_)/.test(afterUpload)) return url;

  const transforms = ['f_auto', 'q_auto', width ? `w_${width}` : null, crop ? `c_${crop}` : null]
    .filter(Boolean)
    .join(',');
  return `${url.slice(0, idx + marker.length)}${transforms}/${afterUpload}`;
}

export function buildCloudinarySrcSet(url, widths = [320, 480, 640]) {
  if (!url || typeof url !== 'string' || !url.includes('res.cloudinary.com')) return undefined;
  if (!url.includes('/image/upload/')) return undefined;
  return widths
    .map((w) => `${optimizeImageUrl(url, { width: w })} ${w}w`)
    .join(', ');
}
