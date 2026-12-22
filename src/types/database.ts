export type DatabaseConnectionState =
  | "connected"
  | "disconnected"
  | "unconfigured";

export interface DatabaseHealthStatus {
  state: DatabaseConnectionState;
  message: string;
  checkedAt: string;
}
