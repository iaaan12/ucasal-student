export function getSessionCookieName(isProduction: boolean): string {
  return isProduction ? "__Host-ucasal-session" : "ucasal-session";
}

export function getSessionCookieOptions(isProduction: boolean, maxAge: number) {
  return {
    httpOnly: true,
    secure: isProduction,
    sameSite: "lax" as const,
    path: "/",
    maxAge,
    priority: "high" as const,
  };
}
