import axios from 'axios';
import { login, register, setAuthToken } from '../auth';

// Mock axios.create BEFORE importing the auth module
vi.mock('axios', () => {
    const mockApiClient = {
        post: vi.fn(),
        defaults: {
            headers: {
                common: {}
            }
        }
    };
    const create = vi.fn(() => mockApiClient);
    return { create, default: { create } };
});

// Now import the auth module AFTER mocking axios

// Get the mocked apiClient instance
const mockApiClient = axios.create();

describe('auth service', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockApiClient.post.mockClear();
        mockApiClient.defaults.headers.common = {};
    });

    describe('login', () => {
        it('should successfully login with valid credentials', async () => {
            const mockCredentials = { username: 'testuser', password: 'testpassword' };
            const mockResponse = { data: { token: 'jwt.token.here' } };
            
            mockApiClient.post.mockResolvedValue(mockResponse);

            const result = await login(mockCredentials);
            expect(result).toEqual(mockResponse);
            expect(mockApiClient.post).toHaveBeenCalledWith('/api/login', mockCredentials);
        });

        it('keeps the status and code of a refused sign-in', async () => {
            mockApiClient.post.mockRejectedValue({ response: { status: 403, data: { code: 'ACCOUNT_PENDING' } } });

            await expect(login({})).rejects.toEqual({ status: 403, code: 'ACCOUNT_PENDING', network: false });
        });

        it('marks a request that got no answer as a network failure', async () => {
            mockApiClient.post.mockRejectedValue(new Error('Network Error'));

            await expect(login({})).rejects.toEqual({ status: undefined, code: undefined, network: true });
        });
    });

    describe('register', () => {
        it('should successfully register with valid user data', async () => {
            const mockUserData = { username: 'newuser', email: 'test@example.com', password: 'password123', role: 'CLIENT' };
            const mockResponse = { data: { message: 'User registered successfully' } };
            
            mockApiClient.post.mockResolvedValue(mockResponse);

            const result = await register(mockUserData);
            expect(result).toEqual(mockResponse.data);
            expect(mockApiClient.post).toHaveBeenCalledWith('/api/register', mockUserData);
        });
    });

    describe('setAuthToken', () => {
        it('should set authorization header when token is provided', () => {
            const token = 'test.jwt.token';
            
            setAuthToken(token);
            expect(mockApiClient.defaults.headers.common['Authorization']).toBe(`Bearer ${token}`);
        });

        it('should remove authorization header when token is null', () => {
            // First set a token
            mockApiClient.defaults.headers.common['Authorization'] = 'Bearer existing.token';
            
            setAuthToken(null);
            expect(mockApiClient.defaults.headers.common['Authorization']).toBeUndefined();
        });
    });
});
