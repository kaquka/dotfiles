# menu-local

Copia del mod `menu` que trae Herdr (Apache 2.0), hecha con `herdr-app do mod.clone`.
Único cambio, marcado `[local]`: cerrar una pestaña pasa por el mod `safe-close`,
que pide confirmación si la pestaña tiene un agente. Al actualizar Herdr, vuelve a
clonar `menu` y reaplica ese cambio.
