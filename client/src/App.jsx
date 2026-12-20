import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import ParticipantAuth from './pages/ParticipantAuth.jsx';
import ParticipantDashboard from './pages/ParticipantDashboard.jsx';
import ArticleQuiz from './pages/ArticleQuiz.jsx';
import Login from './pages/Login.jsx';
import AdminDashboard from './pages/AdminDashboard.jsx';
import { About, Contact } from './pages/Placeholders.jsx';

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<ParticipantAuth />} />
        <Route path="/dashboard" element={<ParticipantDashboard />} />
        <Route path="/quiz/:quizId" element={<ArticleQuiz />} />
        <Route path="/login" element={<Login />} />
        <Route path="/admin/login" element={<Login />} />
        <Route path="/admin" element={<AdminDashboard />} />
        <Route path="/about" element={<About />} />
        <Route path="/contact" element={<Contact />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>

      <p className="text-s  text-center text-gray-500 pt-2 mb-5">
        Made with ❤ by Abhyanshu
      </p>
    </BrowserRouter>
  );
}
