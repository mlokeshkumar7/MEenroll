import { RouterProvider, createHashRouter } from 'react-router-dom';
import Layout from './components/Layout';
import Dashboard from './pages/Dashboard';
import Wizard from './pages/Wizard';
import Customers from './pages/Customers';
import CustomerDetail from './pages/CustomerDetail';
import Generate from './pages/Generate';
import Templates from './pages/Templates';
import ExportBackup from './pages/ExportBackup';
import Settings from './pages/Settings';
import Help from './pages/Help';
import NotFound from './pages/NotFound';

// A hash router keeps routing working on any static host and inside an installed PWA.
// It is created as a "data router" (createHashRouter) so a half-filled form can warn before the person leaves it.
// The two Wizard routes share one key so the form is not reset when a new customer first gets saved and the address changes.
const router = createHashRouter([
  {
    element: <Layout />,
    children: [
      { index: true, element: <Dashboard /> },
      { path: 'customers/new', element: <Wizard key="wizard" /> },
      { path: 'customers/:id/edit', element: <Wizard key="wizard" /> },
      { path: 'customers', element: <Customers /> },
      { path: 'customers/:id', element: <CustomerDetail /> },
      { path: 'generate', element: <Generate /> },
      { path: 'templates', element: <Templates /> },
      { path: 'export', element: <ExportBackup /> },
      { path: 'settings', element: <Settings /> },
      { path: 'help', element: <Help /> },
      { path: '*', element: <NotFound /> },
    ],
  },
]);

export default function App() {
  return <RouterProvider router={router} />;
}
