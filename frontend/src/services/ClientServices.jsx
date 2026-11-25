import axios from "axios";
import { jwtDecode } from "jwt-decode";
import { apiOrigin } from "../config";

// Utility function to handle token and decoding
const getTokenAndDecode = () => {
    const token = localStorage.getItem('token');
    if (!token) throw new Error("Unauthorized. No token found.");

    const decoded = jwtDecode(token);
    const username = decoded?.sub;

    if (!username) throw new Error("Username not found in token.");
    return { token, username };
};

export const handlePostProject = async (project) => {
    try {
        const { token } = getTokenAndDecode();
        const response = await axios.post(
            `/api/project/post`,
            project,
            {
                headers: {
                    'Authorization': `Bearer ${token}`,
                    'Content-Type': 'application/json',
                },
            }
        );
        return response.data;
    } catch (error) {
        console.error("Error posting project:", error);
        alert('Failed to post the project.');
        throw error;
    }
};

export const loadMyApplications = async () => {
    try {
        const { token, username } = getTokenAndDecode();
        const response = await axios.get(
            `/api/client/${username}/my-applications`,
            {
                headers: {
                    'Authorization': `Bearer ${token}`,
                    'Content-Type': 'application/json',
                },
            }
        );
        return response.data;
    } catch (error) {
        console.error("Error loading applications:", error);
        throw error;
    }
};

export const loadMyProjects = async () => {
    try {
        const { token } = getTokenAndDecode();
        const response = await axios.get(
            `/api/project/my-projects`,
            {
                headers: {
                    'Authorization': `Bearer ${token}`,
                    'Content-Type': 'application/json',
                },
            }
        );
        return response.data;
    } catch (error) {
        console.error("Error loading projects:", error);
        throw error;
    }
};

export const handleAcceptApplication = async (applicationId) => {
    try {
        const { token } = getTokenAndDecode();
        const response = await axios.put(
            `/api/application/${applicationId}/approve`,
            null,
            {
                headers: {
                    'Authorization': `Bearer ${token}`,
                    'Content-Type': 'application/json',
                },
            }
        );
        return response.data;
    } catch (error) {
        alert(`Failed to accept application: ${error.response?.data?.message || error.message}`);
        throw error;
    }
};

export const handleRejectApplication = async (applicationId) => {
    try {
        const { token } = getTokenAndDecode();
        const response = await axios.put(
            `/api/application/${applicationId}/reject`,
            null,
            {
                headers: {
                    'Authorization': `Bearer ${token}`,
                    'Content-Type': 'application/json',
                },
            }
        );
        return response.data;
    } catch (error) {
        alert(`Failed to reject application: ${error.response?.data?.message || error.message}`);
        throw error;
    }
};

// Download CV from an application. The endpoint needs the JWT, which window.open cannot send,
// so the file is fetched as a blob and opened from an object URL.
export const downloadCV = async (applicationId) => {
    try {
        const { token } = getTokenAndDecode();
        const response = await axios.get(`/api/application/${applicationId}/download-cv`, {
            headers: { 'Authorization': `Bearer ${token}` },
            responseType: 'blob',
        });
        const url = window.URL.createObjectURL(response.data);
        window.open(url, '_blank');
        setTimeout(() => window.URL.revokeObjectURL(url), 60000);
        return true;
    } catch (error) {
        console.error("Error downloading CV:", error);
        alert("Failed to download CV. Please try again.");
        throw error;
    }
};

// Get client statistics
export const getClientStats = async () => {
    try {
        const { token } = getTokenAndDecode();
        const response = await axios.get(
            `/api/project/client/stats`,
            {
                headers: {
                    'Authorization': `Bearer ${token}`,
                    'Content-Type': 'application/json',
                },
            }
        );
        return response.data;
    } catch (error) {
        console.error("Error loading client statistics:", error);
        throw error;
    }
};
