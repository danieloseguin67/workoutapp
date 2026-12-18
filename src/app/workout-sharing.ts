export type WorkoutShareChannel = 'email' | 'whatsapp';

// External protocol handlers can reject long URLs, especially on Windows.
const MAX_APP_URL_LENGTH = 1800;

export function prepareWorkoutShare(channel: WorkoutShareChannel, title: string, text: string, pasteHint: string): { url: string; needsPaste: boolean } {
  const subject = Array.from(title.replace(/[\r\n]+/g, ' ')).slice(0, 120).join('');
  const createUrl = (message: string): string => channel === 'email'
    ? `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(message.replace(/\r?\n/g, '\r\n'))}`
    : `whatsapp://send?text=${encodeURIComponent(message)}`;
  const fullUrl = createUrl(text);
  if (fullUrl.length <= MAX_APP_URL_LENGTH) return { url: fullUrl, needsPaste: false };
  // The title is already in the email subject. Keep the body short enough to
  // launch the device's app, then let the user paste the complete plan.
  const message = channel === 'email' ? pasteHint : `${subject}\n\n${pasteHint}`;
  return { url: createUrl(message), needsPaste: true };
}
