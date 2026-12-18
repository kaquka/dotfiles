# better-alerts

Copia de [munza/herdr-mods/better-alerts](https://github.com/munza/herdr-mods/tree/main/better-alerts)
(commit `35425e6`, Apache 2.0 en `LICENSE`). Notificaciones de macOS cuando
un agente te necesita o termina sin que lo veas; un clic abre el agente.

El notificador `bin/HerdrAlerts.app` no se versiona: se compila con
`herdr/better-alerts-helper/build.sh`. Cambio local en ese script: compila con
`-target <arch>-apple-macos12.0`, porque sin eso swiftc puede marcar el binario para una
versión de macOS más nueva que la instalada y macOS se niega a abrirlo (error -10825).
