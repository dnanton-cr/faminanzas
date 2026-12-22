# Contabilidad (migrada de Finanzas_NZ)

Módulo dentro de Faminanzas: `js/conta/*` + pestaña **Contabilidad** (solo admin). El lector ve el Tablero con datos reales.

## Arquitectura
- Datos: `families/{fid}/{transacciones,ingresos,estados,presupuesto,config}`; mismos formatos que Finanzas_NZ. Nuevos: `config/ajustes`, campos `_ts` y `borrado` (borrado lógico).
- Montos siempre en USD; el selector ₡/US$ del shell solo cambia la vista. Tasa en `config/ajustes`.
- Gráficos SVG propios (`charts.js`), sin Chart.js ni Tailwind. PDF BAC: pdf.js se carga bajo demanda desde cdnjs.
- Coste gratuito: sincronización incremental (`where _ts > último`) + caché IndexedDB por familia/usuario (se borra al cerrar sesión); escrituras en lotes de 10.

## Orden de despliegue
1. Publicar `firestore.rules` (reglas completas: legado + familias + reuniones, sin reglas abiertas).
2. Publicar el repo (GitHub Pages/Vercel). Probar con el admin.
3. Migrar datos (simulacro primero):
   `python scripts/migrar_a_familia.py --key service-account.json --familia nz` y luego `--aplicar`.
   La cuenta de servicio nunca se sube al repo. Las colecciones antiguas no se borran.
4. En Contabilidad > Ajustes, revisar personas, tasas y categorías; “Recargar todo” si hace falta.

## Pruebas
`node --test test/conta.test.mjs` y `node test/browser.mjs` (Playwright + Firebase simulado).

## Limitaciones conocidas
- Reglas y extracción real de PDF no probadas contra Firebase/pdf.js reales (sin emulador/red en el entorno de desarrollo).
- Plan fijo a 2027; solo PDFs BAC; `upload.py --familia` no se portó.
- Ids de transacciones con montos enteros pueden diferir entre Python y JS (`7500.0` vs `7500`).
- Las demás vistas de Faminanzas siguen con datos de demostración.

## Reuniones (minutas)
- Código: `js/reuniones/` (módulo copiado de Gestión sin cambios + `faminanzas.js`, el adaptador). Datos: `families/{fid}/meetings`; nombres de proyecto en `config/proyectos`; personas sugeridas desde `config/ajustes.personas`.
- Admin lee y escribe. El lector las ve en solo lectura **solo si la familia lo permite**: interruptor en la pestaña Reuniones (lo ve el admin), guardado en `config/visibilidad.reuniones_lector` (apagado por defecto). Las reglas lo hacen cumplir, no solo la pantalla. Reglas con validación de forma (`reunionValida`).
- Migrar las existentes (están en el proyecto nanton-hub, colección `gf_meetings`): ejecutar el script con `--reuniones-key CLAVE_NANTON_HUB.json` (simulacro primero).
- Pruebas: `node --test test/reuniones.test.mjs` (32) y la sección REUNIONES de `test/browser.mjs`.
