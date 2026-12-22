# Contabilidad (migrada de Finanzas_NZ)

Módulo dentro de Faminanzas: `js/conta/*` + pestaña **Contabilidad** (editores y administradores). El lector ve el Tablero con datos reales.

## Acceso, maqueta y roles

- Sin sesión, con un usuario que no está en `families/{fid}/members/{uid}`, con `active != true` o si no se puede verificar la membresía, se muestra la maqueta con datos ficticios. No se cargan los datos operativos de la familia; la única lectura posible es la comprobación de la propia membresía.
- Un miembro activo entra con los datos de su familia. Los roles canónicos son `reader`, `editor` y `admin`; también se aceptan `lector` y `administrador` al leer membresías existentes.
- `reader`: Tablero real y, si `config/visibilidad.reuniones_lector` está activado, Reuniones en solo lectura.
- `editor`: Tablero, Contabilidad operativa y Reuniones; puede registrar/editar datos operativos y minutas, pero no Ajustes, visibilidad, miembros ni el enlace de inversionistas en la navegación.
- `admin`: todos los permisos de editor y la configuración sensible de la familia.
- El identificador de familia usa `nz` de forma predeterminada y puede cambiarse con `window.FAMINANZAS_FAMILY_ID` antes de cargar `js/firebase-auth.js`.
- La maqueta es una capa de presentación aislada: al cambiar de cuenta o de modo se desmontan los módulos reales y se invalidan las cargas asíncronas. Las reglas de `firestore.rules` siguen siendo la barrera de seguridad; publicar solo la interfaz no basta.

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
`node --test test/access.test.mjs test/conta.test.mjs test/reuniones.test.mjs` y `node test/browser.mjs` (Playwright + Firebase simulado). La cobertura de acceso nuevo está en `node test/access-browser.mjs`.

## Limitaciones conocidas
- Reglas y extracción real de PDF no probadas contra Firebase/pdf.js reales (sin emulador/red en el entorno de desarrollo).
- Plan fijo a 2027; solo PDFs BAC; `upload.py --familia` no se portó.
- Ids de transacciones con montos enteros pueden diferir entre Python y JS (`7500.0` vs `7500`).
- Las demás vistas de Faminanzas siguen con datos de demostración.

## Reuniones (minutas)
- Código: `js/reuniones/` (módulo copiado de Gestión sin cambios + `faminanzas.js`, el adaptador). Datos: `families/{fid}/meetings`; nombres de proyecto en `config/proyectos`; personas sugeridas desde `config/ajustes.personas`.
- Editores y administradores leen y escriben. El lector las ve en solo lectura **solo si la familia lo permite**: interruptor en la pestaña Reuniones (lo ve el admin), guardado en `config/visibilidad.reuniones_lector` (apagado por defecto). Las reglas lo hacen cumplir, no solo la pantalla. Reglas con validación de forma (`reunionValida`).
- Migrar las existentes (están en el proyecto nanton-hub, colección `gf_meetings`): ejecutar el script con `--reuniones-key CLAVE_NANTON_HUB.json` (simulacro primero).
- Pruebas: `node --test test/reuniones.test.mjs` (32) y la sección REUNIONES de `test/browser.mjs`.
