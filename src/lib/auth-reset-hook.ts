export interface PasswordResetDispatchPayload {
  userId: string;
  email: string;
  url: string;
  token: string;
}

type ResetHook = (payload: PasswordResetDispatchPayload) => void | Promise<void>;

let activeResetHook: ResetHook | null = null;

export function setPasswordResetDispatchHook(hook: ResetHook | null): void {
  activeResetHook = hook;
}

export function getPasswordResetDispatchHook(): ResetHook | null {
  return activeResetHook;
}
