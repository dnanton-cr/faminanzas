# Contabilidad (migrada de Finanzas_NZ)

Módulos dentro de Faminanzas: `js/conta/*` + pestaña **Contabilidad**, y `js/project-options.js` para Objetivos, Inversiones, Activos, Pasivos, Clientes, Proyectos, Tareas y Reglas.

Hay dos versiones de reglas: `firestore.compatible.rules` conserva los permisos actuales y solo agrega las colecciones nuevas; `firestore.rules` es el modelo siguiente y cambia permisos existentes. Para una publicación compatible debes usar `firestore.compatible.rules`.

## Acceso, maqueta y roles

- Sin sesión, con un usuario que no está en `families/{fid}/members/{uid}`, con `active != true` o si no se puede verificar la membresía, se muestra la maqueta con datos ficticios. No se cargan los datos operativos de la familia; la única lectura posible es la comprobación de la propia membresía.
- Un miembro activo entra con los datos de su familia. Los roles canónicos son `reader`, `editor` y `admin`; también se aceptan los alias heredados `lector`/`read`, `edit`, `administrador` y `administrator`. La membresía se revalida al volver desde la maqueta y se escucha en Firestore para revocar la sesión si se desactiva, borra o cambia de rol.
- En `firestore.compatible.rules`, las colecciones raíz legadas conservan el comportamiento actual: lectura con perfil legado y escritura únicamente para el administrador legado; `/usuarios/{own email}` sigue siendo legible por su propietario. `firestore.rules` es un modelo siguiente con requisitos adicionales de familia `nz` y no es compatible con ese comportamiento.
- `reader`: Tablero real, Objetivos, Inversiones, Activos y Pasivos, Clientes, Proyectos, Tareas y Reglas en solo lectura; si `config/visibilidad.reuniones_lector` está activado, también Reuniones. No ve la pestaña operativa de Contabilidad ni puede escribir.
- `editor`: Tablero y vistas de la familia en solo lectura. En Contabilidad ve las secciones de consulta, pero las pestañas de escritura (`Cargar`, `Ingresos y ahorros` y `Ajustes`) permanecen oculta; en Reuniones solo lee si `config/visibilidad.reuniones_lector` está activado. No puede escribir datos operativos ni minutas.
- `admin`: puede leer y escribir Contabilidad, Reuniones, la configuración sensible y las colecciones de objetivos, inversiones, activos, pasivos, clientes, proyectos, tareas y reglas. En las rutas históricas de la versión compatible, la escritura operativa exige el rol exacto `admin`; los alias se rezervan a las colecciones nuevas.
- Las vistas de `project-options.js` guardan un documento por elemento en `families/{fid}/{coleccion}/{id}`. Las colecciones son `objetivos`, `inversiones`, `activos`, `pasivos`, `clientes`, `proyectos`, `tareas` y `reglas`. En la versión compatible, esas colecciones nuevas permiten lectura a miembros activos con rol válido y escritura a `admin`, `administrador` o `administrator`; las rutas históricas de Contabilidad y Reuniones conservan su regla de escritura para `admin` exacto. Los controles de la interfaz son una segunda barrera, no el único control de seguridad.
- La maqueta conserva los arreglos locales de `index.html` y permite explorar sus controles sin enviar datos. Si una sesión real no puede cargar Firestore, muestra un error y no recurre a esos datos ficticios.
- El identificador de familia usa `nz` de forma predeterminada y puede cambiarse con `window.FAMINANZAS_FAMILY_ID` antes de cargar `js/firebase-auth.js`.
- La maqueta es una capa de presentación aislada: al cambiar de cuenta o de modo se desmontan los módulos reales y se invalidan las cargas asíncronas. Las reglas de `firestore.rules` siguen siendo la barrera de seguridad; publicar solo la interfaz no basta.

## Arquitectura
- Datos operativos: `families/{fid}/{transacciones,ingresos,estados,presupuesto,config}`; mismos formatos que Finanzas_NZ. Nuevos: `config/ajustes`, campos `_ts` y `borrado` (borrado lógico).
- Datos de las vistas de la familia: `families/{fid}/{objetivos,inversiones,activos,pasivos,clientes,proyectos,tareas,reglas}`; cada documento conserva su `id` de Firestore y los campos del formulario.
- Montos de Contabilidad siempre en USD; el selector ₡/US$ del shell solo cambia la vista. Tasa en `config/ajustes`. Los formularios de `project-options.js` conservan los montos en CRC, igual que la maqueta, y el selector solamente cambia su presentación.
- Gráficos SVG propios (`charts.js`), sin Chart.js ni Tailwind. PDF BAC: pdf.js se carga bajo demanda desde cdnjs.
- Coste gratuito: sincronización incremental (`where _ts > último`) + caché IndexedDB por familia/usuario (se borra al cerrar sesión); escrituras en lotes de 10.

## Orden de despliegue
1. Para una publicación compatible, publicar `firestore.compatible.rules` (conserva las reglas actuales y solo agrega las colecciones nuevas). No uses `firestore.rules` si no deseas cambiar los permisos existentes.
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
- Las vistas de `project-options.js` no migran automáticamente los datos ficticios de la maqueta: un administrador debe registrar los datos reales desde cada sección. Si la colección está vacía, se muestra un estado vacío, no una familia ficticia.

## Reuniones (minutas)
- Código: `js/reuniones/` (módulo copiado de Gestión sin cambios + `faminanzas.js`, el adaptador). Datos: `families/{fid}/meetings`; nombres de proyecto en `config/proyectos`; personas sugeridas desde `config/ajustes.personas`.
- En `firestore.compatible.rules`, solo `admin` escribe minutas; `editor` y `lector` las leen en solo lectura **solo si la familia activa `config/visibilidad.reuniones_lector`** (apagado por defecto). El interruptor lo ve el admin y las reglas backend lo hacen cumplir. `firestore.rules` es el modelo siguiente donde `editor` también escribe; no lo mezcles con la publicación compatible. Reglas con validación de forma (`reunionValida`).
- Migrar las existentes (están en el proyecto nanton-hub, colección `gf_meetings`): ejecutar el script con `--reuniones-key CLAVE_NANTON_HUB.json` (simulacro primero).
- Pruebas: `node --test test/reuniones.test.mjs` (32) y la sección REUNIONES de `test/browser.mjs`.
