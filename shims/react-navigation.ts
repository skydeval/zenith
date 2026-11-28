/*
 * A stand-in for `@react-navigation/native`, for the shared modules. Zenith has no
 * React navigation; Thread Lens's route mark reads this context only inside
 * a React hook, which Zenith never calls.
 */
export const NavigationRouteContext = {Provider: undefined, Consumer: undefined}
export const NavigationContext = NavigationRouteContext
const hook = (name: string) => () => {
  throw new Error(`${name}: not in Zenith`)
}
export const useNavigation = hook('useNavigation')
export const useRoute = hook('useRoute')
export const useFocusEffect = hook('useFocusEffect')
export const useIsFocused = hook('useIsFocused')
