import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import '@/app/styles/main.scss';
import {App} from '@/app/ui/app/app';
import {installViewTransitionStallGuard} from './view-transition-stall-guard/view-transition-stall-guard';

installViewTransitionStallGuard();

const rootElement = document.getElementById('root');

if (rootElement) {
  createRoot(rootElement).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
