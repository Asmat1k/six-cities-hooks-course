import {RouterProvider, createBrowserRouter} from 'react-router';
import {getAppRoutes} from '../routes/routes';
import {appStore} from '@/app/store';

// Корневой компонент приложения. Роутер - единственный на всё приложение и
// создаётся один раз, вне рендера (React Router 8, Data Mode): пере-создание
// на каждый рендер потеряло бы состояние навигации. Тот же appStore получают
// loader маршрута предложения (M8) и Provider каркаса.
const router = createBrowserRouter(getAppRoutes(appStore));

export function App() {
  return <RouterProvider router={router} />;
}
