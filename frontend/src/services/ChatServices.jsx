import axios from 'axios';
import { getTokenAndDecode } from '../utils/auth';

export const sendMessage = async (projectId, content) => {
    try {
        const { token } = getTokenAndDecode();
        const response = await axios.post(
            `/api/chat/${projectId}/send`,
            { content },
            {
                headers: {
                    'Authorization': `Bearer ${token}`,
                    'Content-Type': 'application/json',
                },
            }
        );
        return response.data;
    } catch (error) {
        console.error("Error sending message:", error);
        throw error;
    }
};

export const getMessages = async (projectId, { page = 0, size = 50 } = {}) => {
    try {
        const { token } = getTokenAndDecode();
        const response = await axios.get(
            `/api/chat/${projectId}/messages`,
            {
                headers: {
                    'Authorization': `Bearer ${token}`,
                },
                params: { page, size },
            }
        );
        return response.data;
    } catch (error) {
        console.error("Error fetching messages:", error);
        throw error;
    }
};

export const getConversations = async () => {
    try {
        const { token } = getTokenAndDecode();
        const response = await axios.get('/api/conversations', {
            headers: { 'Authorization': `Bearer ${token}` },
        });
        return response.data;
    } catch (error) {
        console.error("Error fetching conversations:", error);
        throw error;
    }
};
