import { render, screen } from '@testing-library/react';
import { BrowserRouter } from 'react-router-dom';
import { PrivateRoute } from '../../components/PrivateRoute';
import { jwtDecode } from 'jwt-decode';
import type { ReactElement, ReactNode } from 'react';

type Props = { children?: ReactNode; [prop: string]: unknown };

// Mock Navigate component
const mockNavigate = vi.fn();
vi.mock('react-router-dom', () => ({
  BrowserRouter: ({ children }: Props) => <div>{children}</div>,
  MemoryRouter: ({ children }: Props) => <div data-testid="memory-router">{children}</div>,
  Routes: ({ children }: Props) => <div>{children}</div>,
  Route: ({ element }: { element?: ReactNode }) => <div>{element}</div>,
  Link: ({ children, to, ...props }: Props & { to: string }) => <a href={to} {...props}>{children}</a>,
  Navigate: ({ to }: { to: string }) => <div data-testid="navigate-to">{`Redirecting to ${to}`}</div>,
  useNavigate: () => mockNavigate,
  useLocation: () => ({ pathname: '/' })
}));

const renderWithRouter = (component: ReactElement) => {
  return render(<BrowserRouter>{component}</BrowserRouter>);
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
      
      vi.mocked(jwtDecode).mockReturnValue({
        sub: 'testuser',
        role: 'CLIENT',
        isVerified: true
      });
      renderWithRouter(
        <PrivateRoute>
          <TestComponent />
        </PrivateRoute>
      );
      
      expect(screen.getByText(/protected content/i)).toBeInTheDocument();
    });

    it('should redirect to login for unauthenticated users', () => {
      // Clear token
      localStorage.removeItem('token');
      renderWithRouter(
        <PrivateRoute>
          <TestComponent />
        </PrivateRoute>
      );
      
      expect(screen.queryByText(/protected content/i)).not.toBeInTheDocument();
      expect(screen.getByTestId('navigate-to')).toHaveTextContent('Redirecting to /login');
    });

    it('should handle role-based access', () => {
      // Mock valid token with CLIENT role
      localStorage.setItem('token', 'valid-token');
      
      vi.mocked(jwtDecode).mockReturnValue({
        sub: 'client',
        role: 'CLIENT',
        isVerified: true
      });
      renderWithRouter(
        <PrivateRoute role="CLIENT">
          <TestComponent />
        </PrivateRoute>
      );
      
      expect(screen.getByText(/protected content/i)).toBeInTheDocument();
    });

    it('should deny access for unauthorized roles', () => {
      // Mock valid token with CLIENT role
      localStorage.setItem('token', 'valid-token');
      
      vi.mocked(jwtDecode).mockReturnValue({
        sub: 'client',
        role: 'CLIENT',
        isVerified: true
      });
      renderWithRouter(
        <PrivateRoute role="ADMIN">
          <TestComponent />
        </PrivateRoute>
      );
      
      expect(screen.queryByText(/protected content/i)).not.toBeInTheDocument();
      expect(screen.getByTestId('navigate-to')).toHaveTextContent('Redirecting to /');
    });
  });
});
