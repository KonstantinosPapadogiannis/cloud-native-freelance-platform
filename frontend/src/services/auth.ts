import axios, { type AxiosResponse } from 'axios';

const apiClient = axios.create({
  headers: {
    'Content-Type': 'application/json',
  },
});

/** What a failed request tells the UI: the HTTP status, the backend error code, or no answer at all. */
export interface AuthFailure {
  status?: number;
  code?: string;
  /** Seconds until the account may try again, when its password attempts are slowed down. */
  retryAfterSeconds?: number;
  network: boolean;
}

type Rejection =
  { response?: { status?: number; data?: { code?: string; retryAfterSeconds?: number } } } | null | undefined;

const failure = (error: unknown): AuthFailure => {
  const response = (error as Rejection)?.response;
  const retryAfter = response?.data?.retryAfterSeconds;
  return {
    status: response?.status,
    code: response?.data?.code,
    ...(typeof retryAfter === 'number' && retryAfter > 0 ? { retryAfterSeconds: retryAfter } : {}),
    network: !response,
  };
};

export interface Credentials {
  username: string;
  password: string;
}

export interface SignUp extends Credentials {
  email: string;
  role: string;
}

/** A password sign-up that waits for approval answers with a ticket to poll {@link pendingStatus} with. */
export interface SignUpResult {
  pendingTicket?: string;
}

export const login = async (credentials: Credentials): Promise<AxiosResponse<{ token: string }>> => {
  try {
    return await apiClient.post('/api/login', credentials);
  } catch (error) {
    throw failure(error);
  }
};

export const register = async (userData: SignUp): Promise<SignUpResult | undefined> => {
  try {
    return (await apiClient.post<SignUpResult>('/api/register', userData)).data;
  } catch (error) {
    throw failure(error);
  }
};

/** After a password sign-up: 204 while pending, 200 with a session once approved, 404 for a spent ticket. */
export const pendingStatus = async (ticket: string): Promise<AxiosResponse<{ token?: string } | undefined>> => {
  try {
    return await apiClient.post('/api/register/status', { ticket });
  } catch (error) {
    throw failure(error);
  }
};

export const setAuthToken = (token: string | null | undefined): void => {
  if (token) {
    apiClient.defaults.headers.common['Authorization'] = `Bearer ${token}`;
  } else {
    delete apiClient.defaults.headers.common['Authorization'];
  }
};
