import { Navigate, Route, Routes } from "react-router-dom"

import { OnboardStageWrapper } from "../components/OnboardStageWrapper"
import { PasswordPage } from "./Password"
import { RecoveryPhrasePage } from "./RecoveryPhrase"
import { WelcomePage } from "./Welcome"

const OnboardingRoutes = () => {
  return (
    <Routes>
      <Route path="/" element={<WelcomePage />} />
      <Route path="password" element={<OnboardStageWrapper stage={1} />}>
        <Route index element={<PasswordPage />} />
      </Route>
      <Route path="recovery-phrase" element={<OnboardStageWrapper stage={2} />}>
        <Route index element={<RecoveryPhrasePage />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}

export default OnboardingRoutes
