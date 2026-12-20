import {RouterProvider, createBrowserRouter} from 'react-router';
import {getAppRoutes} from '../../routes/routes';
import {appStore} from '@/app/store';

const router = createBrowserRouter(getAppRoutes(appStore));

export function App() {
  return <RouterProvider router={router} />;
}
