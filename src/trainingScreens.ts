import { preloadable } from './preloadable'

export const statisticsScreen = preloadable(() => import('./pages/TrainingStatistics'))
export const planTextScreen = preloadable(() => import('./components/PlanText'))
export const progressScreen = preloadable(() => import('./pages/ProgressPage'))

export function preloadTrainingScreens() {
  statisticsScreen.preload()
  planTextScreen.preload()
}
