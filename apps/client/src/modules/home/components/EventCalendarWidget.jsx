import { useMemo } from 'react';
import PropTypes from 'prop-types';

import { useGetAllEventsQuery } from '@/api/eventsAPI';
import { sortedEvents } from '@/utils/eventsHelpers';

import EventCalendar from './EventCalendar';

export function EventCalendarWidget({ onEventClick }) {
  const { data, isLoading } = useGetAllEventsQuery({
    page: 1,
    limit: 200,
    search: '',
  });

  const allEvents = useMemo(() => {
    if (!data?.data?.data) return [];
    return sortedEvents(data.data.data, false);
  }, [data]);

  return (
    <EventCalendar
      events={allEvents}
      isLoading={isLoading}
      onEventClick={onEventClick}
    />
  );
}

EventCalendarWidget.propTypes = {
  onEventClick: PropTypes.func,
};
