# better-alerts

Copia de [munza/herdr-mods/better-alerts](https://github.com/munza/herdr-mods/tree/main/better-alerts)
(commit `35425e6`, Apache 2.0 en `LICENSE`). Notificaciones de macOS cuando
un agente te necesita o termina sin que lo veas; un clic abre el agente.

El notificador `bin/HerdrAlerts.app` no se versiona: se compila con
`herdr/better-alerts-helper/build.sh`. Cambio local en ese script: compila con
`-target <arch>-apple-macos12.0`, porque sin eso swiftc puede marcar el binario para una
versión de macOS más nueva que la instalada y macOS se niega a abrirlo (error -10825).

Cambio local en `words.js` (marcado `[local]`, original en `words.js.orig`): `result()` salta
el editor y el pie de página de abajo (todo lo que queda bajo las reglas `────` de abajo) y
`clean()` borra las rachas de `─`. Sin eso, en Pi el aviso salía lleno de rayas, porque su
pie tiene letras (modelo, ctx, MCP) y el mod lo tomaba como la respuesta.
