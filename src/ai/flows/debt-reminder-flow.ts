'use server';
/**
 * @fileOverview Debt Reminder Flow.
 * Generates personalized professional messages for overdue credits using a fixed template.
 */

import {z} from 'genkit';

const DebtReminderInputSchema = z.object({
  customerName: z.string(),
  customerID: z.string(),
  amountDue: z.number(),
  concept: z.string(),
  startDate: z.string(),
  dueDate: z.string(),
  businessName: z.string().default("Pulpería Yorleny"),
});

const DebtReminderOutputSchema = z.object({
  whatsappMessage: z.string().describe('Cordial message for WhatsApp'),
  smsMessage: z.string().describe('Short direct version for SMS'),
  emailSubject: z.string(),
  emailBody: z.string().describe('Formal business email'),
});

export type DebtReminderInput = z.infer<typeof DebtReminderInputSchema>;
export type DebtReminderOutput = z.infer<typeof DebtReminderOutputSchema>;

/**
 * Generates structured debt reminders based on a professional template.
 * This replaces AI generation to ensure 100% reliability and consistency.
 */
export async function generateDebtReminders(input: DebtReminderInput): Promise<DebtReminderOutput> {
  const { customerName, customerID, amountDue, concept, startDate, dueDate, businessName } = input;
  const formattedAmount = `L ${amountDue.toLocaleString('en-US', { minimumFractionDigits: 2 })}`;

  const whatsappMessage = `Estimado/a *${customerName}* (ID: ${customerID}), le saludamos cordialmente de *${businessName}*.\n\nLe recordamos de manera atenta que su crédito por un monto de *${formattedAmount}*, otorgado el día ${startDate} bajo el concepto de "${concept}", se encuentra vencido desde el pasado ${dueDate}.\n\nLe solicitamos amable y respetuosamente que pase por nuestra sucursal a la brevedad posible para cancelar su saldo pendiente o realizar un abono. Su cumplimiento es muy importante para nosotros.\n\n¡Le deseamos un excelente día!`;

  const smsMessage = `${businessName}: Estimado/a ${customerName}, le recordamos su saldo pendiente de ${formattedAmount} (ID: ${customerID}) vencido el ${dueDate}. Favor pasar a cancelar. Gracias.`;

  const emailSubject = `Recordatorio de Saldo Pendiente - ${businessName}`;
  const emailBody = `Estimado/a ${customerName},\n\nEspero que este mensaje le encuentre bien.\n\nPor parte de ${businessName}, le contactamos para recordarle cordialmente que su cuenta (Identidad: ${customerID}) presenta un saldo pendiente de ${formattedAmount}.\n\nDetalles del Crédito:\n- Concepto: ${concept}\n- Fecha de otorgamiento: ${startDate}\n- Fecha de vencimiento: ${dueDate}\n\nLe solicitamos respetuosamente presentarse en nuestra sucursal para regularizar su situación. Si usted ya realizó el pago, por favor ignore este mensaje.\n\nAgradecemos su atención y su preferencia.\n\nAtentamente,\nDepartamento de Cobranza\n${businessName}`;

  return {
    whatsappMessage,
    smsMessage,
    emailSubject,
    emailBody
  };
}
