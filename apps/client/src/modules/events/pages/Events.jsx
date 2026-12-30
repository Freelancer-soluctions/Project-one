import { useTranslation } from 'react-i18next';

import AlertDialogComponent from '@/components/alertDialog/AlertDialog';
import { BackDashBoard } from '@/components/backDash/BackDashBoard';
import { Spinner } from '@/components/loader/Spinner';

import { EventDialog } from '../components/EventDialog';
import { EventFiltersForm } from '../components/EventFiltersForm';
import { EventList } from '../components/EventList';
import { AttendeeListDialog } from '../components/AttendeeListDialog';
import { useEventsPage } from '../hooks/useEventsPage';
import { pickEventList, pickEventTotal } from '../utils/selectors';

export default function Events() {
  const { t } = useTranslation();
  const page = useEventsPage();

  return (
    <>
      <BackDashBoard link={'/home'} moduleName={t('events')} />
      <div className="relative flex flex-col h-screen">
        {/* Show spinner when loading or fetching */}
        {page.isLoadingAny && <Spinner />}
        {/* Header fijo */}
        <EventFiltersForm
          setSearchQuery={page.handleSearchChange}
          searchQuery={page.searchQuery}
          setIsDialogOpen={page.setIsDialogOpen}
          setEvent={page.setEvent}
          filters={page.filters}
          onFilterChange={page.handleFilterChange}
          onClearFilters={page.handleClearFilters}
          eventTypes={page.dataTypes?.data || []}
        />
        {/* Contenedor con scroll */}
        <div className="flex-1 p-4 overflow-y-auto sm:p-6">
          <EventList
            events={pickEventList(page.dataEvents)}
            pageIndex={page.pageIndex}
            pageSize={page.pageSize}
            total={pickEventTotal(page.dataEvents)}
            onPageChange={page.handlePageChange}
            onEdit={page.handleEditEvent}
            onDelete={page.handleDeleteEvent}
            onAttendStatusChange={page.refetchEvents}
            onViewAttendees={
              page.canViewAttendees
                ? (selectedEvent) => page.setAttendeesEvent(selectedEvent)
                : undefined
            }
          />
        </div>

        <EventDialog
          open={page.isDialogOpen}
          onOpenChange={page.setIsDialogOpen}
          onSubmit={page.handleSubmitDialog}
          event={page.event}
          dataTypes={page.dataTypes?.data}
        />

        <AttendeeListDialog
          open={Boolean(page.attendeesEvent)}
          onOpenChange={(open) => {
            if (!open) page.setAttendeesEvent(null);
          }}
          event={page.attendeesEvent}
        />

        <AlertDialogComponent
          openAlertDialog={page.openAlertDialog}
          setOpenAlertDialog={page.setOpenAlertDialog}
          alertProps={page.alertProps}
        />
      </div>
    </>
  );
}
