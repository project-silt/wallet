import { OnboardBackground } from "./components/OnboardBackground"
import Context from "./context"
import OnboardingRoutes from "./routes"

const Onboarding = () => {
  return (
    <Context>
      <OnboardBackground />
      <div className="h-dvh w-dvw overflow-auto">
        <OnboardingRoutes />
      </div>
    </Context>
  )
}
export default Onboarding
