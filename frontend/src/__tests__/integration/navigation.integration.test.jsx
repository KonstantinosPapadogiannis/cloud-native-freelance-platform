import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { BrowserRouter, MemoryRouter } from 'react-router-dom';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { Login } from '../../pages/Login';
import { Register } from '../../pages/Register';
import { PrivateRoute } from '../../components/PrivateRoute';
import { jwtDecode } from 'jwt-decode';

// Mock Navigate component
const mockNavigate = vi.fn();
vi.mock('react-router-dom', () => ({
  BrowserRouter: ({ children }) => <div>{children}</div>,
  MemoryRouter: ({ children, initialEntries }) => <div data-testid="memory-router">{children}</div>,
  Routes: ({ children }) => <div>{children}</div>,
  Route: ({ element }) => <div>{element}</div>,
  Link: ({ children, to, ...props }) => <a href={to} {...props}>{children}</a>,
  Navigate: ({ to }) => <div data-testid="navigate-to">{`Redirecting to ${to}`}</div>,
  useNavigate: () => mockNavigate,
  useLocation: () => ({ pathname: '/' })
}));

const createMockStore = (initialState = {}) => {
  return configureStore({
    reducer: {
      auth: (state = { user: null, isAuthenticated: false }, action) => {
        switch (action.type) {
          case 'LOGIN_SUCCESS':
            return { ...state, user: action.payload, isAuthenticated: true };
          case 'LOGOUT':
            return { ...state, user: null, isAuthenticated: false };
          default:
            return state;
        }
      }
    },
    preloadedState: initialState
  });
};

const renderWithRouter = (component, initialEntries = ['/'], initialState = {}) => {
  const store = createMockStore(initialState);
  return render(
    <Provider store={store}>
      <BrowserRouter>
        {component}
      </BrowserRouter>
    </Provider>
  );
};

describe('Navigation Integration Tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  describe('PrivateRoute Component', () => {
    const TestComponent = () => <div>Protected Content</div>;

    it('should render component for authenticated users', () => {
      // Mock valid token
      localStorage.setItem('token', 'valid-token');
      
      jwtDecode.mockReturnValue({
        sub: 'testuser',
        role: 'CLIENT',
        isVerified: true
      });

      const authenticatedState = {
        auth: {
          user: { id: 1, username: 'testuser', role: 'CLIENT' },
          isAuthenticated: true
        }
      };

      renderWithRouter(
        <PrivateRoute>
          <TestComponent />
        </PrivateRoute>,
        ['/'],
        authenticatedState
      );
      
      expect(screen.getByText(/protected content/i)).toBeInTheDocument();
    });

    it('should redirect to login for unauthenticated users', () => {
      // Clear token
      localStorage.removeItem('token');

      const unauthenticatedState = {
        auth: { user: null, isAuthenticated: false }
      };

      renderWithRouter(
        <PrivateRoute>
          <TestComponent />
        </PrivateRoute>,
        ['/'],
        unauthenticatedState
      );
      
      expect(screen.queryByText(/protected content/i)).not.toBeInTheDocument();
      expect(screen.getByTestId('navigate-to')).toHaveTextContent('Redirecting to /login');
    });

    it('should handle role-based access', () => {
      // Mock valid token with CLIENT role
      localStorage.setItem('token', 'valid-token');
      
      jwtDecode.mockReturnValue({
        sub: 'client',
        role: 'CLIENT',
        isVerified: true
      });

      const clientState = {
        auth: {
          user: { id: 1, username: 'client', role: 'CLIENT' },
          isAuthenticated: true
        }
      };

      renderWithRouter(
        <PrivateRoute role="CLIENT">
          <TestComponent />
        </PrivateRoute>,
        ['/'],
        clientState
      );
      
      expect(screen.getByText(/protected content/i)).toBeInTheDocument();
    });

    it('should deny access for unauthorized roles', () => {
      // Mock valid token with CLIENT role
      localStorage.setItem('token', 'valid-token');
      
      jwtDecode.mockReturnValue({
        sub: 'client',
        role: 'CLIENT',
        isVerified: true
      });

      const clientState = {
        auth: {
          user: { id: 1, username: 'client', role: 'CLIENT' },
          isAuthenticated: true
        }
      };

      renderWithRouter(
        <PrivateRoute role="ADMIN">
          <TestComponent />
        </PrivateRoute>,
        ['/'],
        clientState
      );
      
      expect(screen.queryByText(/protected content/i)).not.toBeInTheDocument();
      expect(screen.getByTestId('navigate-to')).toHaveTextContent('Redirecting to /');
    });
  });
});
