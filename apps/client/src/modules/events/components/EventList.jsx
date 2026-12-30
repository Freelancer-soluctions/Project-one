import { LuPencil, LuTrash2, LuExternalLink, LuUsers } from 'react-icons/lu';
import { format, parseISO, isValid } from 'date-fns';
import { es } from 'date-fns/locale';
import { useMemo } from 'react';
import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';

import { PaginationControls } from '@/components/PaginationControls';
import {
  getEventTypeColor,
  getModalityIcon,
  getModalityColor,
} from '@/utils/eventsHelpers';
import { Button } from '@/components/ui/button';

import { AttendButton } from './AttendButton';

/** Claves i18n de modalidad (`apps/client/src/locale/*.json`). */
const MODALITY_LABEL_KEYS = {
  ONLINE: 'online',
  IN_PERSON: 'in_person',
  HYBRID: 'hybrid',
};

/**
 * Etiqueta traducida de la modalidad del evento (task 7.1).
 * Cae al código de la modalidad si no hay clave i18n (fallback design D11).
 *
 * @param {string} modality - Código de modalidad (ONLINE/IN_PERSON/HYBRID).
 * @param {Function} t - Traductor de i18next.
 * @returns {string} Etiqueta legible o el código original.
 */
export const getModalityLabel = (modality, t) => {
  const key = MODALITY_LABEL_KEYS[modality];
  if (!key) return modality ?? '';
  return t(key, { defaultValue: modality });
};

/**
 * Normaliza `eventDate` a `yyyy-MM-dd` para agrupar por día sin fragmentar
 * grupos por componentes de hora/segundos.
 *
 * @param {string|Date} value - Fecha del evento (ISO, `yyyy-MM-dd` o Date).
 * @returns {string} Clave de día `yyyy-MM-dd` (o el valor original si es inválido).
 */
export const toDateKey = (value) => {
  if (typeof value === 'string') {
    const match = /^(\d{4}-\d{2}-\d{2})/.exec(value);
    if (match) return match[1];
  }
  const date = value instanceof Date ? value : new Date(value);
  return isValid(date) ? format(date, 'yyyy-MM-dd') : String(value ?? '');
};

/**
 * Texto de cupos disponibles para una tarjeta de evento.
 *
 * @param {Object} event - Evento con `capacity` y `attendeeCount`.
 * @param {number} [event.capacity] - Cupo máximo (0 = ilimitado).
 * @param {number} [event.attendeeCount] - Confirmados actuales.
 * @returns {string} Etiqueta legible de cupos.
 */
const formatCapacity = ({ capacity, attendeeCount }, t) => {
  if (!capacity) return t('unlimited_slots');
  const available = Math.max(capacity - (attendeeCount ?? 0), 0);
  return available > 0
    ? t('slots_available', { count: available })
    : t('no_slots_available');
};

/**
 * Tarjeta de un evento dentro de su grupo de fecha: horario, datos,
 * badges de tipo/modalidad, link de reunión y acciones de edición/borrado.
 *
 * @param {Object} p - Props de la tarjeta.
 * @param {Object} p.event - Evento a renderizar.
 * @param {Function} p.onEdit - Callback de edición.
 * @param {Function} p.onDelete - Callback de borrado.
 * @returns {JSX.Element} Grid del evento.
 */
// eslint-disable-next-line max-lines-per-function -- pre-existing large component; refactor deferred
const EventCard = ({
  event,
  onEdit,
  onDelete,
  onAttendStatusChange,
  onViewAttendees,
}) => {
  const { t } = useTranslation();
  return (
    <div
      key={event.id}
      className="grid grid-cols-1 sm:grid-cols-[120px_1fr] gap-4 items-start rounded-lg border p-4 transition-colors hover:bg-muted/50"
    >
      <div className="flex items-center justify-between text-sm sm:block">
        <div className="font-medium">{event.startTime}</div>
        <div className="text-muted-foreground">{event.endTime}</div>
      </div>
      <div className="flex flex-col justify-between gap-4 sm:flex-row">
        <div className="space-y-1">
          <div className="font-semibold">{event.title}</div>
          <div className="text-sm text-muted-foreground">{event.speaker}</div>
          <div className="text-sm">{event.description}</div>
          <div className="mt-2 flex flex-wrap gap-2 items-center">
            <span
              className={`text-xs px-2 py-1 rounded-full ${getEventTypeColor(event.eventTypes?.code)}`}
            >
              {event.eventTypes?.description}
            </span>
            {event.modality && (
              <span
                className={`text-xs px-2 py-1 rounded-full flex items-center gap-1 ${getModalityColor(event.modality)}`}
              >
                {getModalityIcon(event.modality)}
                {getModalityLabel(event.modality, t)}
              </span>
            )}
            {(event.modality === 'ONLINE' || event.modality === 'HYBRID') &&
              event.meetingUrl && (
                <a
                  href={event.meetingUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs px-2 py-1 rounded-full bg-green-100 text-green-800 flex items-center gap-1 hover:bg-green-200 transition-colors"
                >
                  <LuExternalLink className="h-3 w-3" />
                  {t('join')}
                </a>
              )}
            <span className="text-xs px-2 py-1 rounded-full bg-slate-100 text-slate-800">
              {formatCapacity(event, t)}
            </span>
            {event.userStatus === 'CONFIRMED' && (
              <span className="text-xs px-2 py-1 rounded-full bg-green-100 text-green-800">
                {t('confirmed')}
              </span>
            )}
            {event.userStatus === 'WAITLIST' && (
              <span className="text-xs px-2 py-1 rounded-full bg-amber-100 text-amber-800">
                {t('waitlist')}
              </span>
            )}
          </div>
        </div>
        <div className="flex gap-2">
          <Button variant="ghost" size="icon" onClick={() => onEdit(event)}>
            <LuPencil className="w-4 h-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => onDelete(event.id)}
          >
            <LuTrash2 className="w-4 h-4" />
          </Button>
          <AttendButton
            eventId={event.id}
            userStatus={event.userStatus ?? null}
            onStatusChange={() => onAttendStatusChange?.(event.id)}
          />
          {onViewAttendees && (
            <Button
              variant="ghost"
              size="icon"
              aria-label={t('attendees')}
              onClick={() => onViewAttendees(event)}
            >
              <LuUsers className="w-4 h-4" />
            </Button>
          )}
        </div>
      </div>
    </div>
  );
};

EventCard.propTypes = {
  event: PropTypes.object.isRequired,
  onEdit: PropTypes.func.isRequired,
  onDelete: PropTypes.func.isRequired,
  onAttendStatusChange: PropTypes.func,
  onViewAttendees: PropTypes.func,
};

export function EventList({
  events,
  pageIndex,
  pageSize,
  total,
  onPageChange,
  onEdit,
  onDelete,
  onAttendStatusChange,
  onViewAttendees,
}) {
  const { t } = useTranslation();
  const groupedEvents = useMemo(() => {
    if (!events || events.length === 0) return {};

    return events.reduce((groups, event) => {
      const date = toDateKey(event.eventDate);
      if (!groups[date]) {
        groups[date] = [];
      }
      groups[date].push(event);
      return groups;
    }, {});
  }, [events]);

  return events && events.length > 0 ? (
    <div className="space-y-8">
      {Object.entries(groupedEvents).map(([date, dateEvents]) => (
        <div key={date} className="space-y-4">
          <h2 className="text-lg font-semibold sticky top-0 bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60 py-2">
            {format(parseISO(date), "EEEE d 'de' MMMM, yyyy", { locale: es })}
          </h2>
          {dateEvents.map((event) => (
            <EventCard
              key={event.id}
              event={event}
              onEdit={onEdit}
              onDelete={onDelete}
              onAttendStatusChange={onAttendStatusChange}
              onViewAttendees={onViewAttendees}
            />
          ))}
        </div>
      ))}

      {/* Pagination */}
      {typeof total !== 'undefined' && (
        <PaginationControls
          pageIndex={pageIndex}
          pageSize={pageSize}
          total={total}
          onPageChange={onPageChange}
        />
      )}
    </div>
  ) : (
    <div className="text-lg text-center text-muted-foreground">
      {t('no_events_available')}
    </div>
  );
}

EventList.propTypes = {
  events: PropTypes.array.isRequired,
  pageIndex: PropTypes.number,
  pageSize: PropTypes.number,
  total: PropTypes.number,
  onPageChange: PropTypes.func,
  onEdit: PropTypes.func.isRequired,
  onDelete: PropTypes.func.isRequired,
  onAttendStatusChange: PropTypes.func,
  onViewAttendees: PropTypes.func,
};
