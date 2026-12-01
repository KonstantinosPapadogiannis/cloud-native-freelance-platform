//auth.jsx

import axios from "axios";

// Create an instance of Axios with default configuration for relative paths
const apiClient = axios.create({
    headers: {
        "Content-Type": "application/json",
    },
});

// What a failed request tells the UI: the HTTP status, the backend error code, or no answer at all
const failure = (error) => ({
    status: error.response?.status,
    code: error.response?.data?.code,
    network: !error.response,
});

// Login API call
export const login = async (credentials) => {
    try {
        const response = await apiClient.post("/api/login", credentials);
        return response; // Return the entire response object
    } catch (error) {
        throw failure(error);
    }
};

// Register API call
export const register = async (userData) => {
    try {
        const response = await apiClient.post("/api/register", userData);
        return response.data; // Return the response data
    } catch (error) {
        throw failure(error);
    }
};

// After a password sign-up: 204 while pending, 200 with a session once approved, 404 for a spent ticket.
export const pendingStatus = async (ticket) => {
    try {
        return await apiClient.post("/api/register/status", { ticket });
    } catch (error) {
        throw failure(error);
    }
};

// Add a function to store and retrieve tokens if needed
export const setAuthToken = (token) => {
    if (token) {
        apiClient.defaults.headers.common["Authorization"] = `Bearer ${token}`;
    } else {
        delete apiClient.defaults.headers.common["Authorization"];
    }
};