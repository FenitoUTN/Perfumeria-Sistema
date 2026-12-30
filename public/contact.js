export function whatsappNumber(value) {
  const number = String(value ?? '').trim();
  if (!/^\+?[\d\s().-]+$/.test(number)) return '';

  const digits = number.replace(/\D/g, '');
  let international = digits;
  if (number.startsWith('00')) international = digits.slice(2);
  else if (!number.startsWith('+') && digits.length === 8) international = '506' + digits;
  if (international.startsWith('506') && international.length !== 11) return '';
  return /^[1-9]\d{7,14}$/.test(international) ? international : '';
}
