"use client";

import RouteRecovery from "./RouteRecovery";

export default function GlobalError({ error, reset }) {
  return <html lang="en"><body><RouteRecovery error={error} reset={reset}/></body></html>;
}
