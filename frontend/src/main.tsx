import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, MemoryRouter } from 'react-router-dom';
import '@fontsource/im-fell-great-primer/latin-400.css';
import '@fontsource/im-fell-great-primer/latin-400-italic.css';
import '@fontsource-variable/familjen-grotesk';
import { PORTABLE } from './base';
import App from './App';
import './styles.css';

const Router = PORTABLE ? MemoryRouter : BrowserRouter;
createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <Router>
      <App />
    </Router>
  </React.StrictMode>,
);
