// Shared app context: computed ledger (ctx), navigation, sheets, hidden-amounts mode, alerts.
export const AppCtx = React.createContext(null);
export const useApp = () => React.useContext(AppCtx);
