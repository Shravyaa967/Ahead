import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { FlagsmithProvider } from '@flagsmith/flagsmith/react';
import App from './App';
import { client, flagsmithOptions } from './lib/flagsmith';
import './styles.css';

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');

createRoot(root).render(
  <StrictMode>
    <FlagsmithProvider flagsmith={client} options={flagsmithOptions}>
      <App />
    </FlagsmithProvider>
  </StrictMode>,
);
