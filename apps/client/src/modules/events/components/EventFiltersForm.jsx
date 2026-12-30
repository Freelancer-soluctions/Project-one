import { LuPlus, LuEraser } from 'react-icons/lu';
import { useTranslation } from 'react-i18next';
import PropTypes from 'prop-types';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { FIELD_LIMITS } from '@/config/fieldLimits';

/** Valor sentinel para "sin filtro" en los selects. */
const SELECT_ALL = 'all';

/** Estado inicial de los filtros avanzados del listado de eventos. */
export const EMPTY_EVENT_FILTERS = {
  type: SELECT_ALL,
  dateFrom: '',
  dateTo: '',
  speaker: '',
  status: SELECT_ALL,
  modality: SELECT_ALL,
};

/**
 * Filtro de tipo de evento (select por id numérico).
 *
 * @param {Object} p - Props del filtro.
 * @param {string} p.value - Id seleccionado o `all`.
 * @param {Array} p.eventTypes - Catálogo de tipos (`{ id, code, description }`).
 * @param {Function} p.onChange - Callback `(value)`.
 * @returns {JSX.Element} Control de tipo.
 */
const TypeFilter = ({ value, eventTypes, onChange }) => {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-1.5 w-full sm:w-44">
      <Label htmlFor="filter-type">{t('type')}</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id="filter-type" aria-label={t('type')}>
          <SelectValue placeholder={t('select_type')} />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={SELECT_ALL}>{t('all')}</SelectItem>
          {eventTypes.map((eventType) => (
            <SelectItem key={eventType.id} value={String(eventType.id)}>
              {eventType.description}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
};

TypeFilter.propTypes = {
  value: PropTypes.string.isRequired,
  eventTypes: PropTypes.array.isRequired,
  onChange: PropTypes.func.isRequired,
};

/**
 * Filtro de estado temporal del evento.
 *
 * @param {Object} p - Props del filtro.
 * @param {string} p.value - `upcoming` | `past` | `all`.
 * @param {Function} p.onChange - Callback `(value)`.
 * @returns {JSX.Element} Control de estado.
 */
const StatusFilter = ({ value, onChange }) => {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-1.5 w-full sm:w-44">
      <Label htmlFor="filter-status">{t('status')}</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id="filter-status" aria-label={t('status')}>
          <SelectValue placeholder={t('select_status')} />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={SELECT_ALL}>{t('all_statuses')}</SelectItem>
          <SelectItem value="upcoming">{t('upcoming')}</SelectItem>
          <SelectItem value="past">{t('past')}</SelectItem>
        </SelectContent>
      </Select>
    </div>
  );
};

StatusFilter.propTypes = {
  value: PropTypes.string.isRequired,
  onChange: PropTypes.func.isRequired,
};

/**
 * Filtro de modalidad del evento.
 *
 * @param {Object} p - Props del filtro.
 * @param {string} p.value - `ONLINE` | `IN_PERSON` | `HYBRID` | `all`.
 * @param {Function} p.onChange - Callback `(value)`.
 * @returns {JSX.Element} Control de modalidad.
 */
const ModalityFilter = ({ value, onChange }) => {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-1.5 w-full sm:w-44">
      <Label htmlFor="filter-modality">{t('modality')}</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id="filter-modality" aria-label={t('modality')}>
          <SelectValue placeholder={t('modality')} />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={SELECT_ALL}>{t('all')}</SelectItem>
          <SelectItem value="ONLINE">{t('online')}</SelectItem>
          <SelectItem value="IN_PERSON">{t('in_person')}</SelectItem>
          <SelectItem value="HYBRID">{t('hybrid')}</SelectItem>
        </SelectContent>
      </Select>
    </div>
  );
};

ModalityFilter.propTypes = {
  value: PropTypes.string.isRequired,
  onChange: PropTypes.func.isRequired,
};

/**
 * Fila de filtros avanzados (tipo, estado, modalidad, orador y rango de fechas).
 *
 * @param {Object} p - Props de la fila.
 * @param {Object} p.filters - Filtros activos.
 * @param {Array} p.eventTypes - Catálogo de tipos.
 * @param {Function} [p.onChange] - Callback `(field, value)`.
 * @returns {JSX.Element} Fila de controles avanzados.
 */
const EventAdvancedFilters = ({ filters, eventTypes, onChange }) => {
  const { t } = useTranslation();
  const change = (field) => (value) => onChange?.(field, value);
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-end">
      <TypeFilter
        value={filters.type || SELECT_ALL}
        eventTypes={eventTypes}
        onChange={change('type')}
      />
      <StatusFilter
        value={filters.status || SELECT_ALL}
        onChange={change('status')}
      />
      <ModalityFilter
        value={filters.modality || SELECT_ALL}
        onChange={change('modality')}
      />
      <div className="flex flex-col gap-1.5 w-full sm:w-44">
        <Label htmlFor="filter-speaker">{t('speaker')}</Label>
        <Input
          id="filter-speaker"
          type="text"
          maxLength={FIELD_LIMITS.events.speaker}
          value={filters.speaker}
          onChange={(e) => change('speaker')(e.target.value)}
        />
      </div>
      <div className="flex flex-col gap-1.5 w-full sm:w-40">
        <Label htmlFor="filter-date-from">{t('start_date')}</Label>
        <Input
          id="filter-date-from"
          type="date"
          value={filters.dateFrom}
          onChange={(e) => change('dateFrom')(e.target.value)}
        />
      </div>
      <div className="flex flex-col gap-1.5 w-full sm:w-40">
        <Label htmlFor="filter-date-to">{t('end_date')}</Label>
        <Input
          id="filter-date-to"
          type="date"
          value={filters.dateTo}
          onChange={(e) => change('dateTo')(e.target.value)}
        />
      </div>
    </div>
  );
};

EventAdvancedFilters.propTypes = {
  filters: PropTypes.object.isRequired,
  eventTypes: PropTypes.array.isRequired,
  onChange: PropTypes.func,
};

export const EventFiltersForm = ({
  setSearchQuery,
  searchQuery,
  setIsDialogOpen,
  setEvent,
  filters = EMPTY_EVENT_FILTERS,
  onFilterChange,
  onClearFilters,
  eventTypes = [],
}) => {
  const { t } = useTranslation();

  return (
    <div className="flex flex-col gap-4 p-4 sm:p-6 border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
      <div className="flex flex-col items-start gap-5 sm:flex-row sm:items-center">
        <div className="w-full sm:max-w-sm">
          <Label htmlFor="textSearch">{t('search')}</Label>
          <Input
            id="textSearch"
            type="text"
            maxLength={FIELD_LIMITS.search.searchTerm}
            placeholder="Buscar eventos..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 mt-5">
          <Button
            type="button"
            className="flex-1 md:flex-initial md:w-24"
            variant="success"
            onClick={() => {
              (setIsDialogOpen(true), setEvent({}));
            }}
          >
            {t('add')} <LuPlus className="w-4 h-4 ml-auto opacity-50" />
          </Button>
          <Button
            type="button"
            className="flex-1 md:flex-initial md:w-24"
            variant="outline"
            onClick={() => {
              setSearchQuery('');
              onClearFilters?.();
            }}
          >
            {t('clear')} <LuEraser className="w-4 h-4 ml-auto opacity-50" />
          </Button>
        </div>
      </div>

      <EventAdvancedFilters
        filters={filters}
        eventTypes={eventTypes}
        onChange={onFilterChange}
      />
    </div>
  );
};

EventFiltersForm.propTypes = {
  setSearchQuery: PropTypes.func.isRequired,
  searchQuery: PropTypes.string.isRequired,
  setIsDialogOpen: PropTypes.func.isRequired,
  setEvent: PropTypes.func.isRequired,
  filters: PropTypes.shape({
    type: PropTypes.string,
    dateFrom: PropTypes.string,
    dateTo: PropTypes.string,
    speaker: PropTypes.string,
    status: PropTypes.string,
    modality: PropTypes.string,
  }),
  onFilterChange: PropTypes.func,
  onClearFilters: PropTypes.func,
  eventTypes: PropTypes.arrayOf(
    PropTypes.shape({
      id: PropTypes.oneOfType([PropTypes.number, PropTypes.string]),
      code: PropTypes.string,
      description: PropTypes.string,
    })
  ),
};
