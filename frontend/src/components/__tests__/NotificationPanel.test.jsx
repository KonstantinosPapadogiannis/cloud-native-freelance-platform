import React from 'react';
import { render, screen } from '@testing-library/react';
import NotificationPanel from '../NotificationPanel';

const noop = () => {};
const renderPanel = (notifications) =>
    render(<NotificationPanel notifications={notifications} onMarkAsRead={noop}
        onMarkAllAsRead={noop} onClose={noop} loading={false} error={false} />);

describe('NotificationPanel', () => {
    it('renders the Greek text built from type and params', () => {
        renderPanel([{ id: 1, type: 'PROJECT_APPROVED', read: false,
            params: { projectTitle: 'Ιστοσελίδα' }, timestamp: '2026-11-25T10:00:00+02:00' }]);
        expect(screen.getByText('Το έργο «Ιστοσελίδα» εγκρίθηκε.')).toBeInTheDocument();
    });

    it('shows the neutral fallback for a legacy row with empty params', () => {
        renderPanel([{ id: 2, type: 'NEW_MESSAGE', read: true, params: {},
            message: 'New message from bob', timestamp: '2026-11-25T10:00:00+02:00' }]);
        expect(screen.getByText('Έχετε μια νέα ειδοποίηση.')).toBeInTheDocument();
        expect(screen.queryByText(/bob/)).toBeNull();
    });

    it('shows the empty state in Greek', () => {
        renderPanel([]);
        expect(screen.getByText('Δεν έχετε ειδοποιήσεις ακόμη')).toBeInTheDocument();
    });
});
