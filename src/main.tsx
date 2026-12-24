import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { ErrorScreen } from './components/ErrorScreen';
import './index.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorScreen>
      <App />
    </ErrorScreen>
  </React.StrictMode>
);
