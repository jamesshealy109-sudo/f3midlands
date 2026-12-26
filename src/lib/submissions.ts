export const reviewAddress = 'f3lexington@gmail.com';
export type Group = { name: string; region: string; code: string; url: string };
const clean = (s: string) => s.replace(/[\u0000-\u001f\u007f|]+/g,' ').replace(/\s+/g,' ').trim();

export function composeMail(subject: string, body: string) {
  return 'mailto:' + reviewAddress + '?subject=' + encodeURIComponent(subject.replace(/[\u0000-\u001f\u007f]/g,' ')) +
    '&body=' + encodeURIComponent(body.replace(/\r?\n/g, '\r\n'));
}

export function makeSubmission(ao: Group, sender: string, occasion: string, date: string, cleared: boolean) {
  const fields = [ao.name, ao.region, occasion, sender].map(clean);
  const subject = '[F3 Media] [AO ' + ao.code + '] ' + fields.join(' | ');
  const body = [
    'AO: ' + fields[0] + ' (#' + ao.code + ')',
    'Region: ' + fields[1], 'Group page: ' + ao.url,
    'Submitted by: ' + fields[3], 'Event or workout: ' + fields[2],
    'Date: ' + (date || 'Please add if known'),
    'Permission: ' + (cleared ? 'I have permission to offer the items listed below for public use on F3 Midlands.' : 'Review only. Contact me before using anything.'),
    '', 'Photos or videos offered (filenames or specific album items): ',
    'Private album link, if needed: ', 'Caption or credit: ', '',
    'Please review before publishing. Keep the email address and album link private.',
  ].join('\n');
  return { subject, body, href: composeMail(subject, body) };
}
