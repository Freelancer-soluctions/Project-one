import { EventEmitter } from 'events';

// ============================================================
// notificationBus.ts — Bus de eventos para desacoplar servicios
// ============================================================
// PROPÓSITO: El bus de eventos (EventEmitter) separa la capa de
// servicios (controllers, DAOs, etc.) del transporte de
// notificaciones (SSE). En lugar de importar el SseManager
// directamente en un servicio (creando acoplamiento y posibles
// dependencias circulares), el servicio emite eventos en el bus y
// el busBridge los reenvía a los clientes conectados.
// ============================================================

// Singleton: un solo bus para toda la aplicación
// El límite por defecto de EventEmitter es 10 listeners.
// Aumentamos a 50 para soportar múltiples handlers sin warnings.
const bus = new EventEmitter();
bus.setMaxListeners(50);

// Constantes de eventos — un solo lugar para mantener sincronizados
// los nombres entre emisores (servicios) y receptores (busBridge).
export const BUS_EVENTS = {
  // Emitido cuando se crea una mención en una nota
  // Payload: { noteId, noteTitle, mentionedByUserId, mentionedUserId, excerpt }
  MENTION_CREATED: 'mention:created',

  // Emitido cuando se marcan menciones como leídas
  // Payload: { mentionIds, userId }
  MENTION_READ: 'mention:read',

  // Emitido por el worker de recordatorios por cada destinatario
  // Payload: { userId, eventId, eventTitle, type, eventStart, timestamp }
  EVENT_REMINDER: 'event:reminder',

  // Emitido cuando un asistente en WAITLIST pasa a CONFIRMED (promoción)
  // Payload: { userId, eventId, eventTitle, timestamp }
  WAITLIST_PROMOTED: 'event:waitlist-promoted',

  // Emitido cuando se cancela (soft-delete) un evento con asistentes activos
  // Payload: { userId, eventId, eventTitle, timestamp }
  EVENT_CANCELLED: 'event:cancelled',
} as const;

/**
 * Obtiene la instancia singleton del bus de eventos.
 * @returns Instancia singleton del bus
 */
export const getBus = (): EventEmitter => bus;

// Export default para conveniencia (import simplificado en servicios)
export default bus;
