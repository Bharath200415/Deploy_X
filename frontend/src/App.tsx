import './App.css'
import { Landing } from './components/landing'
import DeployXLanding from './components/landingmain'
import LoginPage from './components/LoginPage'
import { BrowserRouter, Routes, Route } from 'react-router-dom'

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<DeployXLanding />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/deploy" element={<Landing />} />
      </Routes>
    </BrowserRouter>
  )
}

export default App
