import type { Route } from '../lib/router'

/** Pantallas que pueden abrirse sin una sesión autenticada. */
export function requiereSesion(route: Route): boolean {
  return !['home', 'como-funciona', 'entrar', 'crear-cuenta', 'recuperar', 'restablecer', 'auth-callback', 'not-found'].includes(route.name)
}
