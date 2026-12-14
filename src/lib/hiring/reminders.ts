/** Reminder messages for tomorrow's interviews, sent by HR by hand until email/WhatsApp sending is set up. */

export function candidateReminder(v: { name: string; company: string; job: string; date: string; time: string; where: string }) {
  return [
    `Hi ${v.name},`,
    "",
    `This is a reminder of your interview with ${v.company} for the ${v.job} role on ${v.date} at ${v.time}${v.where ? ` (${v.where})` : ""}.`,
    "Please reply to confirm you can make it, or let us know if you need another time.",
    "",
    `Thanks,\n${v.company} HR`,
  ].join("\n");
}

export function panelReminder(v: { candidate: string; job: string; round: string; date: string; time: string; where: string; link: string }) {
  return [
    "Hi,",
    "",
    `Reminder: you are interviewing ${v.candidate} for ${v.job} (${v.round}) on ${v.date} at ${v.time}${v.where ? `, ${v.where}` : ""}.`,
    `The CV and the feedback form are under My interviews: ${v.link}`,
    "",
    "Thanks",
  ].join("\n");
}

/** WhatsApp click-to-chat link with the message typed in. Phone: Indian 10-digit key. */
export function whatsappLink(phoneKey: string, text: string) {
  return `https://wa.me/91${phoneKey}?text=${encodeURIComponent(text)}`;
}
