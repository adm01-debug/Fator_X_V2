/**
 * Destino de mensagem WhatsApp (Zapp Web V2).
 *
 * Contato = telefone (E.164 sem formatacao) ou JID direto.
 * Grupo de trabalho = JID de grupo do Zapp: `<id>@g.us`.
 *
 * O destinatario vai cru para a edge `whatsapp-outbound` (provider Evolution),
 * que aceita telefone e JID e e a autoridade unica de validacao do formato.
 * A classificacao aqui serve para a UI escolher o modo (contato x grupo de
 * trabalho) e para marcar o trace do envio.
 */

export type WhatsAppTargetKind = "direct" | "group";

const GROUP_JID_RE = /^\d[\d-]*@g\.us$/;
const DIRECT_JID_RE = /^\d+@(s\.whatsapp\.net|c\.us|lid)$/;
const PHONE_RE = /^\+?\d{10,15}$/;

export function isGroupJid(value: string): boolean {
  return GROUP_JID_RE.test(value.trim());
}

export function classifyWhatsAppTarget(value: string): WhatsAppTargetKind | null {
  const v = value.trim();
  if (!v) return null;
  if (GROUP_JID_RE.test(v)) return "group";
  if (PHONE_RE.test(v) || DIRECT_JID_RE.test(v)) return "direct";
  return null;
}
