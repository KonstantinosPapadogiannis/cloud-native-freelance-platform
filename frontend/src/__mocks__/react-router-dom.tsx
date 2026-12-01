// Mock για το react-router-dom ώστε να μην φορτώνεται το πραγματικό module κατά τη διάρκεια των tests
import type { ReactNode } from 'react';

type Props = { children?: ReactNode };

const mockNavigate = vi.fn();

export const Link = ({ children, to }: Props & { to: string }) => <a href={to}>{children}</a>;
export const useNavigate = () => mockNavigate;
export const BrowserRouter = ({ children }: Props) => <div>{children}</div>;
export const Route = ({ children }: Props) => <div>{children}</div>;
export const Routes = ({ children }: Props) => <div>{children}</div>; 