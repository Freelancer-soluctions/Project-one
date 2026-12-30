import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

import { AttendeeList } from './AttendeeList';

/**
 * Admin dialog wrapping AttendeeList for a single event.
 *
 * @param {Object} props
 * @param {boolean} props.open - Dialog visibility.
 * @param {Function} props.onOpenChange - Radix open change callback.
 * @param {Object|null} props.event - Selected event (`id`, `title`).
 */
export const AttendeeListDialog = ({ open, onOpenChange, event }) => {
  const { t } = useTranslation();
  if (!event) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>
            {t('attendees')}
            {event.title ? ` — ${event.title}` : ''}
          </DialogTitle>
          <DialogDescription>{event.description || ''}</DialogDescription>
        </DialogHeader>
        <AttendeeList eventId={event.id} />
      </DialogContent>
    </Dialog>
  );
};

AttendeeListDialog.propTypes = {
  open: PropTypes.bool.isRequired,
  onOpenChange: PropTypes.func.isRequired,
  event: PropTypes.object,
};
