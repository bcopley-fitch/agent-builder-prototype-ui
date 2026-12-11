import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { NewAgentPage } from './pages/NewAgentPage';

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/agents/new" element={<NewAgentPage />} />
        <Route path="*" element={<Navigate to="/agents/new" replace />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
