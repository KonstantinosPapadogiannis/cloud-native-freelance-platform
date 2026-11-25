import React from 'react';
import { FaEnvelope, FaCheck, FaBell, FaExclamationTriangle, FaTimes } from 'react-icons/fa';
import { notificationText } from '../utils/notificationText';
import '../styles/notifications/notificationPanel.css';

const formatTime = (iso) => {
    const date = new Date(iso);
    return Number.isNaN(date.getTime()) ? '' : date.toLocaleString('el-GR');
};

const NotificationPanel = ({ notifications, onMarkAsRead, onMarkAllAsRead, onClose, loading, error }) => {

    const getNotificationIcon = (type) => {
        switch (type) {
            case 'APPLICATION_RECEIVED':
            case 'PROJECT_SUBMITTED':
            case 'USER_REGISTERED':
                return <FaEnvelope />;
            case 'APPLICATION_ACCEPTED':
            case 'PROJECT_APPROVED':
            case 'ACCOUNT_APPROVED':
                return <FaCheck />;
            case 'APPLICATION_REJECTED':
            case 'PROJECT_DENIED':
            case 'ACCOUNT_REVOKED':
            case 'REPORT_SUBMITTED':
                return <FaExclamationTriangle />;
            case 'PROJECT_COMPLETED':
                return <FaCheck />;
            case 'NEW_MESSAGE':
                return <FaEnvelope />;
            case 'REPORT_STATUS_CHANGED':
                return <FaBell />;
            default:
                return <FaBell />;
        }
    };

    const handleMarkAsRead = async (notificationId, event) => {
        event.stopPropagation();
        try {
            await onMarkAsRead(notificationId);
        } catch (error) {
            console.error('Failed to mark notification as read:', error);
        }
    };

    const handleMarkAllAsRead = async (event) => {
        event.stopPropagation();
        try {
            await onMarkAllAsRead();
        } catch (error) {
            console.error('Failed to mark all notifications as read:', error);
        }
    };

    const handleClose = (event) => {
        event.stopPropagation();
        onClose();
    };

    // Ensure notifications is always an array
    const safeNotifications = Array.isArray(notifications) ? notifications : [];
    const hasUnreadNotifications = safeNotifications.some(notif => !notif.read);

    return (
        <div className="notification-panel" onClick={(e) => e.stopPropagation()}>
            <div className="notification-header">
                <h3>Ειδοποιήσεις</h3>
                <div className="notification-actions">
                    {hasUnreadNotifications && !loading && (
                        <button onClick={handleMarkAllAsRead} title="Σήμανση όλων ως αναγνωσμένων">
                            Σήμανση όλων ως αναγνωσμένων
                        </button>
                    )}
                    <button onClick={handleClose} className="close-btn" title="Κλείσιμο">
                        <FaTimes />
                    </button>
                </div>
            </div>

                {loading && (
                <div className="notification-loading">
                    <p>Φόρτωση ειδοποιήσεων...</p>
                </div>
                )}
                
                {error && (
                <div className="notification-error">
                    <p>Η φόρτωση των ειδοποιήσεων απέτυχε. Δοκιμάστε ξανά.</p>
                    </div>
                )}
                
            {!loading && !error && (
                <div className="notification-list">
                    {safeNotifications.length === 0 ? (
                    <div className="no-notifications">
                            <FaBell />
                            <p>Δεν έχετε ειδοποιήσεις ακόμη</p>
                    </div>
                    ) : (
                        safeNotifications.map((notification) => (
                        <div 
                            key={notification.id} 
                            className={`notification-item ${!notification.read ? 'unread' : ''}`}
                                onClick={(e) => handleMarkAsRead(notification.id, e)}
                        >
                                <div className="notification-icon">
                                {getNotificationIcon(notification.type)}
                                </div>
                            <div className="notification-content">
                                <p className="notification-message">{notificationText(notification)}</p>
                                    <span className="notification-time">{formatTime(notification.timestamp)}</span>
                            </div>
                        </div>
                    ))
                )}
            </div>
            )}
        </div>
    );
};

export default NotificationPanel; 