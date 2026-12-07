import { safeReturnTo } from "@/lib/auth/return-to";

export const RESET_PASSWORD_PATH = "/reset-password";

export function isPasswordRecoveryRedirect(pathname: string, search: string, hash: string) {
  if (pathname === RESET_PASSWORD_PATH) return false;
  return recoveryType(search, hash) === "recovery";
}

export function passwordRecoveryPath(search: string, hash: string) {
  return `${RESET_PASSWORD_PATH}${search}${hash}`;
}

export function pathAfterAuthCallback(type: string | null, next: string | null) {
  if (type === "recovery") return RESET_PASSWORD_PATH;
  return safeReturnTo(next);
}

function recoveryType(search: string, hash: string) {
  const hashParams = new URLSearchParams(hash.startsWith("#") ? hash.slice(1) : hash);
  const query = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  return hashParams.get("type") ?? query.get("type");
}

export const RECOVERY_REDIRECT_SCRIPT = `(function(){try{var path=window.location.pathname;if(path==="${RESET_PASSWORD_PATH}")return;var hash=window.location.hash||"";var search=window.location.search||"";var hashParams=new URLSearchParams(hash.charAt(0)==="#" ? hash.slice(1) : hash);var query=new URLSearchParams(search);var type=hashParams.get("type")||query.get("type");if(type==="recovery")window.location.replace("${RESET_PASSWORD_PATH}"+search+hash);}catch(e){}})();`;
