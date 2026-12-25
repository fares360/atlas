/**
 * WhatsApp link to the academy. Without NEXT_PUBLIC_WHATSAPP_NUMBER
 * (international format, digits only) WhatsApp asks whom to send the message to.
 */
export const whatsappLink = (message: string) =>
  `https://wa.me/${process.env.NEXT_PUBLIC_WHATSAPP_NUMBER ?? ""}?text=${encodeURIComponent(message)}`;
