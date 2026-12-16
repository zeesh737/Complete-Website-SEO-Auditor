"use client";

import RouteRecovery from "./RouteRecovery";

export default function PageError({ error, reset }) {
  return <RouteRecovery error={error} reset={reset}/>;
}
